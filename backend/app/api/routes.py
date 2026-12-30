from __future__ import annotations

import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import RedirectResponse
from PIL import Image
from sqlalchemy.orm import Session

from app.api.schemas import (
    ApproveEngagementRequest,
    CreateEngagementOpportunityRequest,
    EmergencyStopRequest,
    GeneratePostRequest,
    ImportCommentsRequest,
    ImportPostsRequest,
    IntegrationsConfigRequest,
    KnowledgeBaseRequest,
    LoginRequest,
    NetworkRelationshipRequest,
    PublishNowRequest,
    RefinePostRequest,
    RegisterRequest,
    SaveDraftRequest,
    SchedulePostRequest,
    UpdateAutomationSettingsRequest,
    UpdatePersonalityRequest,
    UpdatePostMetricsRequest,
    UpdateScheduledPostRequest,
)
from app.core.config import UPLOAD_DIR, get_settings, update_env_values
from app.core.database import get_db
from app.core.deps import get_current_user, write_audit_log
from app.core.rate_limit import enforce_rate_limit
from app.core.security import create_access_token, hash_password, verify_password
from app.models.entities import (
    AuditLog,
    AutomationSettings,
    ContentDraft,
    ContentIdea,
    EngagementHistory,
    EngagementQueue,
    HistoricalComment,
    HistoricalPost,
    KnowledgeBaseEntry,
    LinkedInAccount,
    NetworkRelationship,
    Notification,
    PublishedPost,
    ScheduledPost,
    User,
    UserProfile,
    WritingPersonality,
)
from app.services.ai_content_service import (
    analyze_uploaded_images,
    generate_content_ideas,
    generate_post_approaches,
    refine_post_content,
)
from app.services.analytics_service import (
    build_analytics_dashboard,
    evaluate_inactivity_and_growth_alerts,
)
from app.services.embedding_service import embed_text
from app.services.engagement_service import (
    approve_and_execute_engagement,
    queue_engagement_opportunity,
)
from app.services.linkedin_service import (
    build_oauth_authorization_url,
    compute_capabilities,
    exchange_code_and_connect,
    publish_post_to_linkedin,
    validate_oauth_state,
)
from app.services.linkedin_import_service import import_linkedin_archive
from app.services.personality_service import (
    analyze_and_update_personality,
    learn_from_approved_post,
)
from app.services.scheduler_service import execute_scheduled_post, process_due_scheduled_posts

router = APIRouter(prefix="/api/v1", dependencies=[Depends(enforce_rate_limit)])


def _serialize_user(user: User, db: Session) -> Dict[str, Any]:
    profile = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "headline": profile.headline if profile else "",
        "timezone": profile.timezone if profile else "Asia/Kolkata",
        "location": profile.location if profile else "",
    }


def _parse_local_iso(iso_str: str, tz_name: str) -> datetime:
    cleaned = iso_str.strip()
    dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=ZoneInfo(tz_name))
    return dt.astimezone(timezone.utc)


# ---------------- AUTH & ACCOUNT ----------------

@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=400, detail="An account with this email already exists.")
    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    db.add(UserProfile(user_id=user.id))
    db.add(AutomationSettings(user_id=user.id))
    db.add(LinkedInAccount(user_id=user.id, connection_mode="disconnected"))
    db.commit()

    write_audit_log(db, user.id, "user_registered", "user", user.id, {}, request)
    db.commit()
    token = create_access_token(user.id, user.email)
    return {"access_token": token, "token_type": "bearer", "user": _serialize_user(user, db)}


@router.post("/auth/login")
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    write_audit_log(db, user.id, "user_login", "user", user.id, {}, request)
    db.commit()
    token = create_access_token(user.id, user.email)
    return {"access_token": token, "token_type": "bearer", "user": _serialize_user(user, db)}


@router.get("/auth/me")
def get_me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"user": _serialize_user(user, db)}


@router.delete("/auth/account")
def delete_account(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    uid = user.id
    write_audit_log(db, uid, "account_deleted", "user", uid, {"email": user.email}, request)
    db.delete(user)
    db.commit()
    return {"deleted": True, "message": "All user data and encrypted tokens permanently deleted."}


# ---------------- OVERVIEW ----------------

@router.get("/overview")
def get_overview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    account = db.query(LinkedInAccount).filter(LinkedInAccount.user_id == user.id).first()
    settings_row = db.query(AutomationSettings).filter(AutomationSettings.user_id == user.id).first()
    analytics = build_analytics_dashboard(db, user.id)

    upcoming_scheduled = (
        db.query(ScheduledPost)
        .filter(ScheduledPost.user_id == user.id, ScheduledPost.status.in_(["scheduled", "awaiting_approval"]))
        .order_by(ScheduledPost.scheduled_for_utc.asc())
        .all()
    )
    pending_mentions = (
        db.query(EngagementQueue)
        .filter(EngagementQueue.user_id == user.id, EngagementQueue.category == "mention", EngagementQueue.status == "pending")
        .count()
    )
    pending_comments = (
        db.query(EngagementQueue)
        .filter(EngagementQueue.user_id == user.id, EngagementQueue.category != "mention", EngagementQueue.status == "pending")
        .count()
    )
    unread_notifications = (
        db.query(Notification)
        .filter(Notification.user_id == user.id, Notification.is_read == False)  # noqa: E712
        .order_by(Notification.created_at.desc())
        .limit(8)
        .all()
    )
    ideas = (
        db.query(ContentIdea)
        .filter(ContentIdea.user_id == user.id, ContentIdea.status == "active")
        .order_by(ContentIdea.created_at.desc())
        .limit(3)
        .all()
    )
    caps = compute_capabilities(account)

    return {
        "user": _serialize_user(user, db),
        "linkedin": {
            "connection_mode": account.connection_mode if account else "disconnected",
            "display_name": account.display_name if account else "",
            "headline": account.headline if account else "",
            "scopes": account.scopes if account else [],
            "capabilities": caps["capabilities"],
        },
        "global_emergency_stop": settings_row.global_emergency_stop if settings_row else False,
        "engagement_mode": settings_row.engagement_mode if settings_row else "approval",
        "kpis": {
            "total_posts_published": analytics["summary"]["total_posts"],
            "upcoming_scheduled_count": len(upcoming_scheduled),
            "pending_comments": pending_comments,
            "pending_replies": pending_mentions,
            "posting_streak_weeks": analytics["summary"]["posting_streak_weeks"],
            "days_since_last_post": analytics["summary"]["days_since_last_post"],
            "recent_impressions": analytics["summary"]["total_impressions"],
            "engagement_rate": analytics["summary"]["engagement_rate"],
            "followers_count": analytics["summary"]["followers_count"],
            "follower_growth": analytics["summary"]["follower_growth"],
            "has_estimated_data": analytics["has_estimated_data"],
        },
        "ai_recommendations": analytics["ai_insights"],
        "notifications": [
            {
                "id": n.id,
                "type": n.notification_type,
                "title": n.title,
                "message": n.message,
                "action_url": n.action_url,
                "is_read": n.is_read,
                "created_at": n.created_at.isoformat(),
            }
            for n in unread_notifications
        ],
        "top_ideas": [
            {
                "id": i.id,
                "topic": i.topic,
                "category": i.category,
                "suggested_hook": i.suggested_hook,
            }
            for i in ideas
        ],
        "upcoming_posts": [
            {
                "id": s.id,
                "topic": s.topic,
                "scheduled_for_utc": s.scheduled_for_utc.isoformat(),
                "timezone": s.timezone,
                "status": s.status,
            }
            for s in upcoming_scheduled[:4]
        ],
    }


# ---------------- LINKEDIN INTEGRATION ----------------

@router.get("/linkedin/status")
def linkedin_status(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    account = db.query(LinkedInAccount).filter(LinkedInAccount.user_id == user.id).first()
    caps = compute_capabilities(account)
    return {
        "account": {
            "connection_mode": account.connection_mode if account else "disconnected",
            "member_urn": account.member_urn if account else "",
            "display_name": account.display_name if account else "",
            "email": account.email if account else "",
            "headline": account.headline if account else "",
            "profile_url": account.profile_url if account else "",
            "scopes": account.scopes if account else [],
            "last_synced_at": account.last_synced_at.isoformat() if account and account.last_synced_at else None,
        },
        **caps,
    }


@router.get("/linkedin/connect-url")
def linkedin_connect_url(user: User = Depends(get_current_user)):
    return build_oauth_authorization_url(user.id)


@router.get("/linkedin/callback")
async def linkedin_callback(code: str = "", state: str = "", error: str = "", error_description: str = "", db: Session = Depends(get_db)):
    if error:
        from urllib.parse import urlencode
        q = urlencode({"linkedin_error": error, "linkedin_error_desc": error_description})
        return RedirectResponse(url=f"http://localhost:5173/?{q}")
    user_id = validate_oauth_state(state)
    if not user_id or not code:
        return RedirectResponse(url="http://localhost:5173/?linkedin_error=invalid_state")
    try:
        account = await exchange_code_and_connect(db, user_id, code)
    except Exception:
        return RedirectResponse(url="http://localhost:5173/?linkedin_error=oauth_exchange_failed")
    write_audit_log(db, user_id, "linkedin_oauth_connected", "linkedin_account", account.id, {"scopes": account.scopes})
    db.commit()
    return RedirectResponse(url="http://localhost:5173/?linkedin_connected=1")


@router.post("/linkedin/import-archive")
async def import_linkedin_export_archive(
    request: Request,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    fname = file.filename or ""
    if not (fname.lower().endswith(".zip") or fname.lower().endswith(".csv")):
        raise HTTPException(status_code=400, detail="Upload a LinkedIn export .zip or .csv file.")
    raw = await file.read()
    if len(raw) > 25 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Archive file exceeds 25MB limit.")
    counts = import_linkedin_archive(db, user.id, fname, raw)
    write_audit_log(db, user.id, "linkedin_archive_imported", "historical_data", user.id, counts, request)
    db.commit()
    return {"imported": counts}


@router.post("/linkedin/disconnect")
def linkedin_disconnect(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    account = db.query(LinkedInAccount).filter(LinkedInAccount.user_id == user.id).first()
    if account:
        account.connection_mode = "disconnected"
        account.access_token_enc = None
        account.refresh_token_enc = None
        account.scopes = []
        account.capabilities_json = compute_capabilities(account)
        write_audit_log(db, user.id, "linkedin_disconnected", "linkedin_account", account.id, {}, request)
        db.commit()
    return {"disconnected": True}


@router.post("/linkedin/import-posts")
def import_historical_posts(
    payload: ImportPostsRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    imported = 0
    for item in payload.posts:
        text = str(item.get("content", "")).strip()
        if not text:
            continue
        db.add(
            HistoricalPost(
                user_id=user.id,
                linkedin_post_urn=str(item.get("urn", "")),
                content=text,
                topic=str(item.get("topic", "Imported")),
                content_format=str(item.get("format", "text")),
                likes_count=int(item.get("likes", 0) or 0),
                comments_count=int(item.get("comments", 0) or 0),
                reposts_count=int(item.get("reposts", 0) or 0),
                impressions_count=int(item.get("impressions", 0) or 0),
                source="import",
                embedding_json=embed_text(text),
            )
        )
        imported += 1
    db.commit()
    profile = analyze_and_update_personality(db, user.id)
    write_audit_log(db, user.id, "historical_posts_imported", "historical_post", imported, {}, request)
    db.commit()
    return {"imported": imported, "samples_analyzed": profile.samples_analyzed}


@router.post("/linkedin/import-comments")
def import_historical_comments(
    payload: ImportCommentsRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    imported = 0
    for item in payload.comments:
        text = str(item.get("comment_text", "")).strip()
        if not text:
            continue
        db.add(
            HistoricalComment(
                user_id=user.id,
                target_author=str(item.get("target_author", "Connection")),
                target_post_excerpt=str(item.get("target_post_excerpt", "")),
                comment_text=text,
                context_type=str(item.get("context_type", "technical")),
                source="import",
                embedding_json=embed_text(text),
            )
        )
        imported += 1
    db.commit()
    profile = analyze_and_update_personality(db, user.id)
    return {"imported": imported, "samples_analyzed": profile.samples_analyzed}


# ---------------- UPLOADS & CONTENT GENERATION ----------------

@router.post("/uploads")
async def upload_images(
    files: List[UploadFile] = File(...),
    user: User = Depends(get_current_user),
):
    settings = get_settings()
    max_bytes = settings.max_upload_mb * 1024 * 1024
    allowed_exts = {".jpg", ".jpeg", ".png", ".webp"}
    saved_urls: List[str] = []

    for upload in files[:6]:
        ext = Path(upload.filename or "").suffix.lower()
        if ext not in allowed_exts:
            raise HTTPException(status_code=400, detail=f"Unsupported file type '{ext}'. Allowed: jpg, jpeg, png, webp.")
        content = await upload.read()
        if len(content) > max_bytes:
            raise HTTPException(status_code=400, detail=f"File exceeds {settings.max_upload_mb}MB limit.")
        filename = f"u{user.id}_{uuid.uuid4().hex[:12]}{ext}"
        dest = UPLOAD_DIR / filename
        dest.write_bytes(content)
        try:
            with Image.open(dest) as img:
                img.verify()
        except Exception:
            dest.unlink(missing_ok=True)
            raise HTTPException(status_code=400, detail="Uploaded file is not a valid image.")
        saved_urls.append(f"/uploads/{filename}")

    return {"media_urls": saved_urls}


@router.post("/posts/generate")
def generate_post(
    payload: GeneratePostRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    vision = None
    if payload.media_urls and payload.analyze_images:
        vision = analyze_uploaded_images(db, user.id, payload.media_urls, payload.topic)
    result = generate_post_approaches(
        db=db,
        user_id=user.id,
        topic=payload.topic,
        context_notes=payload.context_notes,
        media_urls=payload.media_urls,
        vision_summary=vision,
    )
    return {**result, "vision_analysis": vision}


@router.post("/posts/refine")
def refine_post(
    payload: RefinePostRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return refine_post_content(
        db=db,
        user_id=user.id,
        content=payload.content,
        action=payload.action,
        target_tone=payload.target_tone,
        instruction=payload.instruction,
    )


@router.get("/posts/drafts")
def list_drafts(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(ContentDraft)
        .filter(ContentDraft.user_id == user.id)
        .order_by(ContentDraft.updated_at.desc())
        .all()
    )
    return [
        {
            "id": d.id,
            "topic": d.topic,
            "context_notes": d.context_notes,
            "approach": d.approach,
            "hook": d.hook,
            "body": d.body,
            "cta": d.cta,
            "hashtags": d.hashtags,
            "full_content": d.full_content,
            "media_urls": d.media_urls,
            "status": d.status,
            "updated_at": d.updated_at.isoformat(),
        }
        for d in rows
    ]


@router.post("/posts/drafts", status_code=201)
def save_draft(
    payload: SaveDraftRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    draft = ContentDraft(
        user_id=user.id,
        topic=payload.topic,
        context_notes=payload.context_notes,
        approach=payload.approach,
        hook=payload.hook,
        body=payload.body,
        cta=payload.cta,
        hashtags=payload.hashtags,
        full_content=payload.full_content,
        media_urls=payload.media_urls,
        status=payload.status,
    )
    db.add(draft)
    db.commit()
    db.refresh(draft)
    return {"id": draft.id, "status": draft.status}


@router.post("/posts/publish-now")
def publish_now(
    payload: PublishNowRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings_row = db.query(AutomationSettings).filter(AutomationSettings.user_id == user.id).first()
    if settings_row and settings_row.global_emergency_stop:
        raise HTTPException(
            status_code=423,
            detail="Global Emergency Stop is enabled. Resume automation in Settings before publishing.",
        )
    account = db.query(LinkedInAccount).filter(LinkedInAccount.user_id == user.id).first()
    result = publish_post_to_linkedin(account, payload.content, payload.media_urls)
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("error", "Publishing failed."))

    published = PublishedPost(
        user_id=user.id,
        linkedin_post_id=result["linkedin_post_id"],
        linkedin_post_url=result.get("linkedin_post_url", ""),
        topic=payload.topic,
        content_format="image" if payload.media_urls else "text",
        content=payload.content,
        media_urls=payload.media_urls,
        is_simulated=bool(result.get("is_simulated", False)),
        metrics_source="estimated" if result.get("is_simulated") else "actual",
    )
    db.add(published)
    db.flush()
    write_audit_log(
        db,
        user.id,
        "post_published_now",
        "published_post",
        published.id,
        {"is_simulated": published.is_simulated, "linkedin_post_id": published.linkedin_post_id},
        request,
    )
    db.commit()
    db.refresh(published)

    learn_from_approved_post(
        db=db,
        user_id=user.id,
        content=payload.content,
        topic=payload.topic,
        content_format=published.content_format,
        source="published",
        linkedin_post_urn=published.linkedin_post_id,
    )

    return {
        "published_post_id": published.id,
        "linkedin_post_id": published.linkedin_post_id,
        "linkedin_post_url": published.linkedin_post_url,
        "is_simulated": published.is_simulated,
        "message": result.get("message", "Published."),
    }


# ---------------- CALENDAR & SCHEDULING ----------------

@router.get("/calendar")
def get_calendar(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    scheduled = (
        db.query(ScheduledPost)
        .filter(ScheduledPost.user_id == user.id)
        .order_by(ScheduledPost.scheduled_for_utc.asc())
        .all()
    )
    published = (
        db.query(PublishedPost)
        .filter(PublishedPost.user_id == user.id)
        .order_by(PublishedPost.published_at.desc())
        .all()
    )
    drafts = (
        db.query(ContentDraft)
        .filter(ContentDraft.user_id == user.id, ContentDraft.status == "draft")
        .order_by(ContentDraft.updated_at.desc())
        .all()
    )
    return {
        "scheduled": [
            {
                "id": s.id,
                "topic": s.topic,
                "content": s.content,
                "media_urls": s.media_urls,
                "scheduled_for_utc": s.scheduled_for_utc.isoformat(),
                "timezone": s.timezone,
                "require_final_approval": s.require_final_approval,
                "is_approved": s.is_approved,
                "status": s.status,
                "retry_count": s.retry_count,
                "last_error": s.last_error,
            }
            for s in scheduled
        ],
        "published": [
            {
                "id": p.id,
                "topic": p.topic,
                "content": p.content,
                "media_urls": p.media_urls,
                "published_at": p.published_at.isoformat(),
                "linkedin_post_id": p.linkedin_post_id,
                "linkedin_post_url": p.linkedin_post_url,
                "is_simulated": p.is_simulated,
                "impressions": p.impressions,
                "reactions": p.reactions,
                "comments_count": p.comments_count,
                "reposts": p.reposts,
                "metrics_source": p.metrics_source,
            }
            for p in published
        ],
        "drafts": [
            {
                "id": d.id,
                "topic": d.topic,
                "full_content": d.full_content,
                "media_urls": d.media_urls,
                "updated_at": d.updated_at.isoformat(),
            }
            for d in drafts
        ],
    }


@router.post("/calendar/schedule", status_code=201)
def schedule_post(
    payload: SchedulePostRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        utc_dt = _parse_local_iso(payload.scheduled_for_iso, payload.timezone)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid scheduled date/time or timezone.")

    idem = payload.idempotency_key or f"sched-{user.id}-{uuid.uuid4().hex[:12]}"
    existing = (
        db.query(ScheduledPost)
        .filter(ScheduledPost.user_id == user.id, ScheduledPost.idempotency_key == idem)
        .first()
    )
    if existing:
        return {"id": existing.id, "status": existing.status, "duplicate_prevented": True}

    status_val = (
        "awaiting_approval"
        if (payload.require_final_approval and not payload.is_approved)
        else "scheduled"
    )
    sched = ScheduledPost(
        user_id=user.id,
        draft_id=payload.draft_id,
        topic=payload.topic,
        content=payload.content,
        media_urls=payload.media_urls,
        scheduled_for_utc=utc_dt,
        timezone=payload.timezone,
        require_final_approval=payload.require_final_approval,
        is_approved=payload.is_approved,
        status=status_val,
        idempotency_key=idem,
    )
    db.add(sched)
    db.flush()
    write_audit_log(
        db,
        user.id,
        "post_scheduled",
        "scheduled_post",
        sched.id,
        {"scheduled_for_utc": utc_dt.isoformat(), "timezone": payload.timezone},
        request,
    )
    db.commit()
    db.refresh(sched)
    return {"id": sched.id, "status": sched.status, "scheduled_for_utc": sched.scheduled_for_utc.isoformat()}


@router.patch("/calendar/{post_id}")
def update_scheduled_post(
    post_id: int,
    payload: UpdateScheduledPostRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sched = (
        db.query(ScheduledPost)
        .filter(ScheduledPost.id == post_id, ScheduledPost.user_id == user.id)
        .first()
    )
    if not sched:
        raise HTTPException(status_code=404, detail="Scheduled post not found.")
    if payload.content is not None:
        sched.content = payload.content
    if payload.timezone is not None:
        sched.timezone = payload.timezone
    if payload.scheduled_for_iso is not None:
        sched.scheduled_for_utc = _parse_local_iso(payload.scheduled_for_iso, sched.timezone)
    if payload.require_final_approval is not None:
        sched.require_final_approval = payload.require_final_approval
    if payload.is_approved is not None:
        sched.is_approved = payload.is_approved
        if sched.is_approved and sched.status == "awaiting_approval":
            sched.status = "scheduled"
    if payload.status is not None:
        sched.status = payload.status
    db.commit()
    db.refresh(sched)
    return {"id": sched.id, "status": sched.status, "scheduled_for_utc": sched.scheduled_for_utc.isoformat()}


@router.post("/calendar/{post_id}/retry")
def retry_scheduled_post(
    post_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sched = (
        db.query(ScheduledPost)
        .filter(ScheduledPost.id == post_id, ScheduledPost.user_id == user.id)
        .first()
    )
    if not sched:
        raise HTTPException(status_code=404, detail="Scheduled post not found.")
    settings_row = db.query(AutomationSettings).filter(AutomationSettings.user_id == user.id).first()
    if settings_row and settings_row.global_emergency_stop:
        raise HTTPException(status_code=423, detail="Global Emergency Stop is active.")
    sched.is_approved = True
    published = execute_scheduled_post(db, sched)
    return {
        "published": bool(published),
        "status": sched.status,
        "last_error": sched.last_error,
    }


@router.post("/calendar/run-due")
def trigger_due_jobs(user: User = Depends(get_current_user)):
    processed = process_due_scheduled_posts()
    return {"processed": processed}


@router.delete("/calendar/{post_id}")
def cancel_scheduled_post(
    post_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sched = (
        db.query(ScheduledPost)
        .filter(ScheduledPost.id == post_id, ScheduledPost.user_id == user.id)
        .first()
    )
    if not sched:
        raise HTTPException(status_code=404, detail="Scheduled post not found.")
    sched.status = "cancelled"
    db.commit()
    return {"cancelled": True, "id": post_id}


# ---------------- ENGAGEMENT INBOX & HISTORY ----------------

@router.get("/engagement/queue")
def list_engagement_queue(
    category: str = Query(default="all"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(EngagementQueue).filter(EngagementQueue.user_id == user.id)
    if category != "all":
        query = query.filter(EngagementQueue.category == category)
    items = query.order_by(EngagementQueue.created_at.desc()).all()
    history = (
        db.query(EngagementHistory)
        .filter(EngagementHistory.user_id == user.id)
        .order_by(EngagementHistory.executed_at.desc())
        .limit(20)
        .all()
    )
    return {
        "items": [
            {
                "id": i.id,
                "category": i.category,
                "person_name": i.person_name,
                "person_headline": i.person_headline,
                "person_profile_url": i.person_profile_url,
                "original_post_content": i.original_post_content,
                "original_post_url": i.original_post_url,
                "selection_reason": i.selection_reason,
                "ai_comment": i.ai_comment,
                "edited_comment": i.edited_comment,
                "risk_level": i.risk_level,
                "sensitivity_flags": i.sensitivity_flags,
                "can_auto_publish": i.can_auto_publish,
                "status": i.status,
                "created_at": i.created_at.isoformat(),
            }
            for i in items
        ],
        "history": [
            {
                "id": h.id,
                "category": h.category,
                "person_name": h.person_name,
                "original_post_url": h.original_post_url,
                "comment_text": h.comment_text,
                "execution_mode": h.execution_mode,
                "executed_at": h.executed_at.isoformat(),
            }
            for h in history
        ],
    }


@router.post("/engagement/queue", status_code=201)
def add_engagement_opportunity(
    payload: CreateEngagementOpportunityRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = queue_engagement_opportunity(
        db=db,
        user_id=user.id,
        category=payload.category,
        person_name=payload.person_name,
        person_headline=payload.person_headline,
        person_profile_url=payload.person_profile_url,
        original_post_content=payload.original_post_content,
        original_post_url=payload.original_post_url,
        selection_reason=payload.selection_reason,
    )
    return {"id": item.id, "ai_comment": item.ai_comment, "risk_level": item.risk_level}


@router.post("/engagement/{item_id}/approve")
def approve_engagement(
    item_id: int,
    payload: ApproveEngagementRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = (
        db.query(EngagementQueue)
        .filter(EngagementQueue.id == item_id, EngagementQueue.user_id == user.id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Engagement item not found.")
    result = approve_and_execute_engagement(
        db=db,
        user_id=user.id,
        item=item,
        edited_comment=payload.edited_comment,
        mark_manually_posted=payload.mark_manually_posted,
    )
    if not result.get("ok"):
        raise HTTPException(status_code=400, detail=result.get("error", "Cannot execute engagement."))
    write_audit_log(
        db,
        user.id,
        "engagement_approved",
        "engagement_queue",
        item.id,
        {"execution_mode": result.get("execution_mode")},
        request,
    )
    db.commit()
    return {
        "id": item.id,
        "status": item.status,
        "execution_mode": result.get("execution_mode"),
        "message": result.get("message"),
    }


@router.post("/engagement/{item_id}/ignore")
def ignore_engagement(
    item_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = (
        db.query(EngagementQueue)
        .filter(EngagementQueue.id == item_id, EngagementQueue.user_id == user.id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Engagement item not found.")
    item.status = "ignored"
    db.commit()
    return {"id": item.id, "status": "ignored"}


# ---------------- MY NETWORK ----------------

@router.get("/network")
def list_network(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(NetworkRelationship)
        .filter(NetworkRelationship.user_id == user.id)
        .order_by(NetworkRelationship.relationship_strength.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "person_name": r.person_name,
            "profile_url": r.profile_url,
            "headline": r.headline,
            "company": r.company,
            "relationship_strength": r.relationship_strength,
            "interactions_count": r.interactions_count,
            "mutual_engagements": r.mutual_engagements,
            "content_categories": r.content_categories,
            "recent_post_summary": r.recent_post_summary,
            "recent_post_url": r.recent_post_url,
            "notes": r.notes,
        }
        for r in rows
    ]


@router.post("/network", status_code=201)
def create_network_contact(
    payload: NetworkRelationshipRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rel = NetworkRelationship(
        user_id=user.id,
        person_name=payload.person_name,
        profile_url=payload.profile_url,
        headline=payload.headline,
        company=payload.company,
        relationship_strength=payload.relationship_strength,
        content_categories=payload.content_categories,
        recent_post_summary=payload.recent_post_summary,
        recent_post_url=payload.recent_post_url,
        notes=payload.notes,
        last_interacted_at=datetime.now(timezone.utc),
    )
    db.add(rel)
    db.commit()
    db.refresh(rel)
    return {"id": rel.id}


@router.delete("/network/{rel_id}")
def delete_network_contact(
    rel_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rel = (
        db.query(NetworkRelationship)
        .filter(NetworkRelationship.id == rel_id, NetworkRelationship.user_id == user.id)
        .first()
    )
    if not rel:
        raise HTTPException(status_code=404, detail="Relationship not found.")
    db.delete(rel)
    db.commit()
    return {"deleted": True}


# ---------------- CONTENT IDEAS ----------------

@router.get("/ideas")
def list_ideas(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(ContentIdea)
        .filter(ContentIdea.user_id == user.id, ContentIdea.status == "active")
        .order_by(ContentIdea.created_at.desc())
        .all()
    )
    return [
        {
            "id": i.id,
            "topic": i.topic,
            "category": i.category,
            "why_relevant": i.why_relevant,
            "suggested_hook": i.suggested_hook,
            "storytelling_angle": i.storytelling_angle,
            "reading_links": i.reading_links,
            "status": i.status,
        }
        for i in rows
    ]


@router.post("/ideas/generate")
def regenerate_ideas(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    created = generate_content_ideas(db, user.id)
    return {"generated": len(created)}


@router.post("/ideas/{idea_id}/dismiss")
def dismiss_idea(idea_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    idea = db.query(ContentIdea).filter(ContentIdea.id == idea_id, ContentIdea.user_id == user.id).first()
    if not idea:
        raise HTTPException(status_code=404, detail="Idea not found.")
    idea.status = "dismissed"
    db.commit()
    return {"dismissed": True}


# ---------------- ANALYTICS & REMINDERS ----------------

@router.get("/analytics")
def get_analytics(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return build_analytics_dashboard(db, user.id)


@router.post("/analytics/check-reminders")
def check_reminders_now(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    created = evaluate_inactivity_and_growth_alerts(db, user.id)
    return {
        "created_count": len(created),
        "notifications": [{"id": n.id, "title": n.title, "message": n.message} for n in created],
    }


@router.patch("/published/{post_id}/metrics")
def update_post_metrics(
    post_id: int,
    payload: UpdatePostMetricsRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    post = db.query(PublishedPost).filter(PublishedPost.id == post_id, PublishedPost.user_id == user.id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Published post not found.")
    post.impressions = payload.impressions
    post.reactions = payload.reactions
    post.comments_count = payload.comments_count
    post.reposts = payload.reposts
    post.metrics_source = payload.metrics_source
    db.commit()
    return {"updated": True, "id": post.id}


# ---------------- WRITING PERSONALITY ----------------

@router.get("/personality")
def get_personality(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = db.query(WritingPersonality).filter(WritingPersonality.user_id == user.id).first()
    if not profile:
        profile = analyze_and_update_personality(db, user.id)
    return {
        "writing_personality": profile.writing_personality,
        "preferred_tone": profile.preferred_tone,
        "vocabulary_preferences": profile.vocabulary_preferences,
        "common_expressions": profile.common_expressions,
        "typical_post_structure": profile.typical_post_structure,
        "commenting_personality": profile.commenting_personality,
        "topics_of_interest": profile.topics_of_interest,
        "avoided_expressions": profile.avoided_expressions,
        "opening_hooks": profile.opening_hooks,
        "emoji_usage": profile.emoji_usage,
        "avg_post_length": profile.avg_post_length,
        "avg_paragraph_length": profile.avg_paragraph_length,
        "hashtag_style": profile.hashtag_style,
        "style_summary": profile.style_summary,
        "samples_analyzed": profile.samples_analyzed,
        "last_trained_at": profile.last_trained_at.isoformat() if profile.last_trained_at else None,
    }


@router.patch("/personality")
def update_personality(
    payload: UpdatePersonalityRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(WritingPersonality).filter(WritingPersonality.user_id == user.id).first()
    if not profile:
        profile = analyze_and_update_personality(db, user.id)
    if payload.preferred_tone is not None:
        profile.preferred_tone = payload.preferred_tone
    if payload.avoided_expressions is not None:
        profile.avoided_expressions = payload.avoided_expressions
    if payload.topics_of_interest is not None:
        profile.topics_of_interest = payload.topics_of_interest
    if payload.emoji_usage is not None:
        profile.emoji_usage = payload.emoji_usage
    if payload.hashtag_style is not None:
        profile.hashtag_style = payload.hashtag_style
    db.commit()
    return {"updated": True}


@router.post("/personality/retrain")
def retrain_personality(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = analyze_and_update_personality(db, user.id)
    return {"retrained": True, "samples_analyzed": profile.samples_analyzed}


# ---------------- KNOWLEDGE BASE ----------------

@router.get("/kb")
def list_kb(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(KnowledgeBaseEntry)
        .filter(KnowledgeBaseEntry.user_id == user.id)
        .order_by(KnowledgeBaseEntry.updated_at.desc())
        .all()
    )
    return [
        {
            "id": k.id,
            "entry_type": k.entry_type,
            "title": k.title,
            "organization": k.organization,
            "date_range": k.date_range,
            "description": k.description,
            "outcomes": k.outcomes,
            "tags": k.tags,
        }
        for k in rows
    ]


@router.post("/kb", status_code=201)
def create_kb_entry(
    payload: KnowledgeBaseRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    entry = KnowledgeBaseEntry(
        user_id=user.id,
        entry_type=payload.entry_type,
        title=payload.title,
        organization=payload.organization,
        date_range=payload.date_range,
        description=payload.description,
        outcomes=payload.outcomes,
        tags=payload.tags,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {"id": entry.id}


@router.patch("/kb/{entry_id}")
def update_kb_entry(
    entry_id: int,
    payload: KnowledgeBaseRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    entry = (
        db.query(KnowledgeBaseEntry)
        .filter(KnowledgeBaseEntry.id == entry_id, KnowledgeBaseEntry.user_id == user.id)
        .first()
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Knowledge base entry not found.")
    entry.entry_type = payload.entry_type
    entry.title = payload.title
    entry.organization = payload.organization
    entry.date_range = payload.date_range
    entry.description = payload.description
    entry.outcomes = payload.outcomes
    entry.tags = payload.tags
    db.commit()
    return {"updated": True, "id": entry.id}


@router.delete("/kb/{entry_id}")
def delete_kb_entry(
    entry_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    entry = (
        db.query(KnowledgeBaseEntry)
        .filter(KnowledgeBaseEntry.id == entry_id, KnowledgeBaseEntry.user_id == user.id)
        .first()
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Knowledge base entry not found.")
    db.delete(entry)
    db.commit()
    return {"deleted": True}


# ---------------- AUTOMATION SETTINGS, NOTIFICATIONS & AUDIT ----------------

@router.get("/settings")
def get_automation_settings(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.query(AutomationSettings).filter(AutomationSettings.user_id == user.id).first()
    if not row:
        row = AutomationSettings(user_id=user.id)
        db.add(row)
        db.commit()
        db.refresh(row)
    return {
        "engagement_mode": row.engagement_mode,
        "global_emergency_stop": row.global_emergency_stop,
        "default_timezone": row.default_timezone,
        "inactivity_threshold_days": row.inactivity_threshold_days,
        "reminder_cooldown_hours": row.reminder_cooldown_hours,
        "max_daily_comments": row.max_daily_comments,
        "comment_cooldown_minutes": row.comment_cooldown_minutes,
        "auto_publish_scheduled": row.auto_publish_scheduled,
        "auto_approve_low_risk_mentions": row.auto_approve_low_risk_mentions,
        "monitored_topics": row.monitored_topics,
    }


@router.patch("/settings")
def update_automation_settings(
    payload: UpdateAutomationSettingsRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.query(AutomationSettings).filter(AutomationSettings.user_id == user.id).first()
    if not row:
        row = AutomationSettings(user_id=user.id)
        db.add(row)
    for field, value in payload.model_dump(exclude_none=True).items():
        setattr(row, field, value)
    if payload.default_timezone:
        profile = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
        if profile:
            profile.timezone = payload.default_timezone
    write_audit_log(db, user.id, "automation_settings_updated", "automation_settings", row.id, payload.model_dump(exclude_none=True), request)
    db.commit()
    return {"updated": True}


@router.post("/settings/emergency-stop")
def toggle_emergency_stop(
    payload: EmergencyStopRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.query(AutomationSettings).filter(AutomationSettings.user_id == user.id).first()
    if not row:
        row = AutomationSettings(user_id=user.id)
        db.add(row)
    row.global_emergency_stop = payload.paused
    write_audit_log(db, user.id, "global_emergency_stop_toggled", "automation_settings", row.id, {"paused": payload.paused}, request)
    db.commit()
    return {"global_emergency_stop": row.global_emergency_stop}


@router.post("/notifications/{notif_id}/read")
def mark_notification_read(
    notif_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.query(Notification).filter(Notification.id == notif_id, Notification.user_id == user.id).first()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found.")
    notif.is_read = True
    db.commit()
    return {"read": True}


@router.get("/settings/integrations")
def get_integration_config(user: User = Depends(get_current_user)):
    cfg = get_settings()
    cid = cfg.linkedin_client_id
    return {
        "linkedin_configured": bool(cfg.linkedin_client_id and cfg.linkedin_client_secret),
        "linkedin_client_id_masked": f"{cid[:4]}...{cid[-4:]}" if len(cid) >= 8 else ("configured" if cid else ""),
        "linkedin_redirect_uri": cfg.linkedin_redirect_uri,
        "linkedin_scopes": cfg.linkedin_scopes,
        "gemini_configured": bool(cfg.gemini_api_key),
    }


@router.put("/settings/integrations")
def save_integration_config(
    payload: IntegrationsConfigRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    updates: Dict[str, str] = {}
    if payload.linkedin_client_id is not None and payload.linkedin_client_id.strip():
        updates["LINKEDIN_CLIENT_ID"] = payload.linkedin_client_id.strip()
    if payload.linkedin_client_secret is not None and payload.linkedin_client_secret.strip():
        updates["LINKEDIN_CLIENT_SECRET"] = payload.linkedin_client_secret.strip()
    if payload.linkedin_redirect_uri is not None and payload.linkedin_redirect_uri.strip():
        updates["LINKEDIN_REDIRECT_URI"] = payload.linkedin_redirect_uri.strip()
    if payload.linkedin_scopes is not None and payload.linkedin_scopes.strip():
        updates["LINKEDIN_SCOPES"] = payload.linkedin_scopes.strip()
    if payload.gemini_api_key is not None and payload.gemini_api_key.strip():
        updates["GEMINI_API_KEY"] = payload.gemini_api_key.strip()

    cfg = update_env_values(updates)
    write_audit_log(
        db,
        user.id,
        "integration_credentials_updated",
        "integrations",
        user.id,
        {"keys_updated": list(updates.keys())},
        request,
    )
    db.commit()
    return {
        "saved": True,
        "linkedin_configured": bool(cfg.linkedin_client_id and cfg.linkedin_client_secret),
        "gemini_configured": bool(cfg.gemini_api_key),
        "linkedin_redirect_uri": cfg.linkedin_redirect_uri,
    }


@router.get("/audit-logs")
def list_audit_logs(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(AuditLog)
        .filter(AuditLog.user_id == user.id)
        .order_by(AuditLog.created_at.desc())
        .limit(40)
        .all()
    )
    return [
        {
            "id": r.id,
            "action": r.action,
            "resource_type": r.resource_type,
            "resource_id": r.resource_id,
            "details": r.details_json,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]
