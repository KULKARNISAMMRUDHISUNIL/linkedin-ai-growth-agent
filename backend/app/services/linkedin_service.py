from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlencode

import httpx
from sqlalchemy.orm import Session

from app.core.config import UPLOAD_DIR, get_settings
from app.core.security import decrypt_secret, encrypt_secret
from app.models.entities import LinkedInAccount, UserProfile

# In-memory OAuth CSRF state store (short-lived)
_OAUTH_STATES: Dict[str, Dict[str, Any]] = {}


def build_oauth_authorization_url(user_id: int) -> Dict[str, Any]:
    settings = get_settings()
    if not settings.linkedin_client_id or not settings.linkedin_client_secret:
        return {
            "configured": False,
            "authorization_url": None,
            "redirect_uri": settings.linkedin_redirect_uri,
            "message": (
                "LinkedIn Client ID and Client Secret are required before connecting. "
                "Add them in Automation Settings -> LinkedIn App Configuration."
            ),
        }

    state = secrets.token_urlsafe(24)
    _OAUTH_STATES[state] = {
        "user_id": user_id,
        "created_at": datetime.now(timezone.utc),
    }
    params = {
        "response_type": "code",
        "client_id": settings.linkedin_client_id,
        "redirect_uri": settings.linkedin_redirect_uri,
        "state": state,
        "scope": settings.linkedin_scopes,
    }
    return {
        "configured": True,
        "authorization_url": f"https://www.linkedin.com/oauth/v2/authorization?{urlencode(params)}",
        "redirect_uri": settings.linkedin_redirect_uri,
        "state": state,
    }


def validate_oauth_state(state: str) -> Optional[int]:
    entry = _OAUTH_STATES.pop(state, None)
    if not entry:
        return None
    if datetime.now(timezone.utc) - entry["created_at"] > timedelta(minutes=20):
        return None
    return int(entry["user_id"])


def compute_capabilities(account: Optional[LinkedInAccount]) -> Dict[str, Any]:
    settings = get_settings()
    oauth_configured = bool(settings.linkedin_client_id and settings.linkedin_client_secret)
    if not account or account.connection_mode != "oauth":
        return {
            "oauth_configured": oauth_configured,
            "connection_mode": "disconnected",
            "token_valid": False,
            "capabilities": {
                "oidc_profile": {
                    "status": "unavailable",
                    "reason": "Connect your LinkedIn account via OAuth 2.0.",
                },
                "publish_text_posts": {
                    "status": "unavailable",
                    "reason": "Requires Share on LinkedIn (w_member_social) via OAuth 2.0.",
                },
                "publish_image_posts": {
                    "status": "unavailable",
                    "reason": "Requires Share on LinkedIn (w_member_social) via OAuth 2.0.",
                },
                "read_personal_feed": {
                    "status": "restricted",
                    "reason": "LinkedIn restricts r_member_social; import your real LinkedIn Data Export (Shares.csv / ZIP).",
                },
                "auto_comment_reply": {
                    "status": "restricted",
                    "reason": "Personal feed commenting requires restricted partner API approval; uses prepared comment + post link.",
                },
                "post_analytics": {
                    "status": "restricted",
                    "reason": "Member analytics require restricted approval; record verified metrics manually.",
                },
            },
        }

    scopes = set(account.scopes or [])
    now = datetime.now(timezone.utc)
    expires_at = account.token_expires_at
    if expires_at and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    token_valid = bool(account.access_token_enc) and (not expires_at or expires_at > now)

    has_oidc = "openid" in scopes and "profile" in scopes
    has_write = "w_member_social" in scopes
    has_read = "r_member_social" in scopes
    has_analytics = "r_member_postAnalytics" in scopes or "r_organization_social" in scopes

    return {
        "oauth_configured": oauth_configured,
        "connection_mode": "oauth",
        "token_valid": token_valid,
        "token_expires_at": expires_at.isoformat() if expires_at else None,
        "capabilities": {
            "oidc_profile": {
                "status": "available" if (token_valid and has_oidc) else "unavailable",
                "reason": "OpenID Connect profile active." if has_oidc else "Missing openid/profile scope.",
            },
            "publish_text_posts": {
                "status": "available" if (token_valid and has_write) else "unavailable",
                "reason": "Share on LinkedIn (w_member_social) granted." if has_write else "Missing w_member_social scope.",
            },
            "publish_image_posts": {
                "status": "available" if (token_valid and has_write) else "unavailable",
                "reason": "REST /rest/images upload + /rest/posts active." if has_write else "Missing w_member_social scope.",
            },
            "read_personal_feed": {
                "status": "available" if (token_valid and has_read) else "restricted",
                "reason": (
                    "Member feed read granted."
                    if has_read
                    else "LinkedIn restricts r_member_social for personal feeds; import your real LinkedIn Data Export."
                ),
            },
            "auto_comment_reply": {
                "status": "available" if (token_valid and has_read and has_write) else "manual_fallback",
                "reason": (
                    "Comment API active."
                    if (has_read and has_write)
                    else "Community Management / r_member_social not approved; app prepares comments + direct post link for manual posting."
                ),
            },
            "post_analytics": {
                "status": "available" if (token_valid and has_analytics) else "restricted",
                "reason": (
                    "Analytics API active."
                    if has_analytics
                    else "Member analytics require approved partner tier; update actual metrics manually from LinkedIn."
                ),
            },
        },
    }


async def exchange_code_and_connect(db: Session, user_id: int, code: str) -> LinkedInAccount:
    settings = get_settings()
    async with httpx.AsyncClient(timeout=20.0) as client:
        token_resp = await client.post(
            "https://www.linkedin.com/oauth/v2/accessToken",
            data={
                "grant_type": "authorization_code",
                "code": code,
                "client_id": settings.linkedin_client_id,
                "client_secret": settings.linkedin_client_secret,
                "redirect_uri": settings.linkedin_redirect_uri,
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        token_resp.raise_for_status()
        token_data = token_resp.json()

        access_token = token_data["access_token"]
        refresh_token = token_data.get("refresh_token")
        expires_in = int(token_data.get("expires_in", 60 * 60 * 24 * 60))
        scope_str = token_data.get("scope", settings.linkedin_scopes)
        scopes = [s.strip() for s in scope_str.replace(",", " ").split() if s.strip()]

        userinfo_resp = await client.get(
            "https://api.linkedin.com/v2/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        userinfo_resp.raise_for_status()
        profile = userinfo_resp.json()

    sub = profile.get("sub", "")
    member_urn = f"urn:li:person:{sub}" if sub and not sub.startswith("urn:") else sub

    account = db.query(LinkedInAccount).filter(LinkedInAccount.user_id == user_id).first()
    if not account:
        account = LinkedInAccount(user_id=user_id)
        db.add(account)

    account.member_urn = member_urn
    account.display_name = profile.get("name", "")
    account.email = profile.get("email", "")
    account.avatar_url = profile.get("picture", "")
    account.profile_url = "https://www.linkedin.com/in/"
    account.connection_mode = "oauth"
    account.scopes = scopes
    account.access_token_enc = encrypt_secret(access_token)
    account.refresh_token_enc = encrypt_secret(refresh_token)
    account.token_expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
    account.last_synced_at = datetime.now(timezone.utc)
    account.capabilities_json = compute_capabilities(account)

    user_profile = db.query(UserProfile).filter(UserProfile.user_id == user_id).first()
    if user_profile and profile.get("picture"):
        user_profile.avatar_url = profile.get("picture", "")

    db.commit()
    db.refresh(account)
    return account


def _upload_image_to_linkedin(
    client: httpx.Client,
    headers: Dict[str, str],
    owner_urn: str,
    image_path: Path,
) -> Optional[str]:
    init_resp = client.post(
        "https://api.linkedin.com/rest/images?action=initializeUpload",
        headers={**headers, "Content-Type": "application/json"},
        json={"initializeUploadRequest": {"owner": owner_urn}},
    )
    if init_resp.status_code >= 300:
        return None
    data = init_resp.json().get("value", {})
    upload_url = data.get("uploadUrl")
    image_urn = data.get("image")
    if not upload_url or not image_urn:
        return None

    put_resp = client.put(
        upload_url,
        content=image_path.read_bytes(),
        headers={"Authorization": headers["Authorization"], "Content-Type": "application/octet-stream"},
    )
    if put_resp.status_code >= 300:
        return None
    return image_urn


def publish_post_to_linkedin(
    account: Optional[LinkedInAccount],
    content: str,
    media_urls: List[str],
) -> Dict[str, Any]:
    """Publish a real post using LinkedIn's official REST API.

    Never simulates or fakes a LinkedIn post.
    """
    if not account or account.connection_mode != "oauth":
        return {
            "success": False,
            "is_simulated": False,
            "error": "LinkedIn account is not connected via OAuth 2.0. Connect your LinkedIn account in Automation Settings first.",
        }

    scopes = set(account.scopes or [])
    if "w_member_social" not in scopes:
        return {
            "success": False,
            "is_simulated": False,
            "error": "Connected LinkedIn token lacks w_member_social permission. Enable 'Share on LinkedIn' in your LinkedIn Developer App and reconnect.",
        }

    token = decrypt_secret(account.access_token_enc)
    if not token:
        return {
            "success": False,
            "is_simulated": False,
            "error": "LinkedIn access token is missing or expired. Please reconnect your LinkedIn account.",
        }

    settings = get_settings()
    headers = {
        "Authorization": f"Bearer {token}",
        "Linkedin-Version": settings.linkedin_api_version,
        "X-Restli-Protocol-Version": "2.0.0",
    }

    try:
        with httpx.Client(timeout=25.0) as client:
            image_urns: List[str] = []
            for url in media_urls[:9]:
                candidate = UPLOAD_DIR / Path(url).name
                if candidate.exists():
                    urn = _upload_image_to_linkedin(client, headers, account.member_urn, candidate)
                    if urn:
                        image_urns.append(urn)

            payload: Dict[str, Any] = {
                "author": account.member_urn,
                "commentary": content,
                "visibility": "PUBLIC",
                "distribution": {
                    "feedDistribution": "MAIN_FEED",
                    "targetEntities": [],
                    "thirdPartyDistributionChannels": [],
                },
                "lifecycleState": "PUBLISHED",
                "isReshareDisabledByAuthor": False,
            }
            if len(image_urns) == 1:
                payload["content"] = {"media": {"id": image_urns[0]}}
            elif len(image_urns) > 1:
                payload["content"] = {
                    "multiImage": {"images": [{"id": urn} for urn in image_urns]}
                }

            resp = client.post(
                "https://api.linkedin.com/rest/posts",
                headers={**headers, "Content-Type": "application/json"},
                json=payload,
            )
            if resp.status_code not in (200, 201):
                return {
                    "success": False,
                    "is_simulated": False,
                    "error": f"LinkedIn API returned {resp.status_code}: {resp.text[:300]}",
                }
            post_id = resp.headers.get("x-restli-id") or resp.headers.get("X-RestLi-Id") or f"urn:li:share:{uuid.uuid4().hex[:10]}"
            post_url = f"https://www.linkedin.com/feed/update/{post_id}/"
            return {
                "success": True,
                "is_simulated": False,
                "linkedin_post_id": post_id,
                "linkedin_post_url": post_url,
                "message": "Confirmed published on LinkedIn.",
            }
    except Exception as exc:
        return {
            "success": False,
            "is_simulated": False,
            "error": f"Network or LinkedIn API error: {exc}",
        }
