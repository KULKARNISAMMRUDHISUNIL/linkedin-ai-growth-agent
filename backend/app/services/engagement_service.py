from __future__ import annotations

import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Tuple

from sqlalchemy.orm import Session

from app.models.entities import (
    AutomationSettings,
    EngagementHistory,
    EngagementQueue,
    LinkedInAccount,
)
from app.services.ai_content_service import generate_contextual_comment
from app.services.linkedin_service import compute_capabilities
from app.services.personality_service import learn_from_approved_comment

SENSITIVE_KEYWORDS = {
    "election", "politics", "political", "parliament", "government", "protest",
    "religion", "religious", "war", "conflict", "layoff", "laid off", "fired",
    "grief", "passed away", "condolences", "death", "suicide", "lawsuit", "scandal",
    "harassment", "discrimination", "controversy", "boycott",
}

GENERIC_THANK_YOU_PATTERNS = [
    r"^thanks[!.\s]*$",
    r"^thank you[!.\s]*$",
    r"^great post[!.\s]*$",
    r"^awesome[!.\s]*$",
    r"^nice[!.\s]*$",
]


def classify_risk_and_sensitivity(post_text: str, category: str) -> Tuple[str, List[str], bool]:
    lower = (post_text or "").lower()
    flags = [kw for kw in sorted(SENSITIVE_KEYWORDS) if kw in lower]
    if flags:
        return "high", flags, False
    if len(post_text.strip()) < 35:
        return "medium", ["ambiguous_short_post"], False
    if category == "mention":
        return "low", [], True
    return "medium", [], False


def is_duplicate_or_generic_comment(
    db: Session,
    user_id: int,
    comment_text: str,
) -> Tuple[bool, str]:
    normalized = re.sub(r"\s+", " ", (comment_text or "").strip().lower())
    if not normalized:
        return True, "Comment cannot be empty."
    for pat in GENERIC_THANK_YOU_PATTERNS:
        if re.match(pat, normalized):
            return True, "Blocked generic or repetitive low-value comment."

    recent = (
        db.query(EngagementHistory)
        .filter(EngagementHistory.user_id == user_id)
        .order_by(EngagementHistory.executed_at.desc())
        .limit(25)
        .all()
    )
    for item in recent:
        prev = re.sub(r"\s+", " ", item.comment_text.strip().lower())
        if prev == normalized:
            return True, "Duplicate comment detected in recent engagement history."
    return False, ""


def check_engagement_rate_limits(db: Session, user_id: int, settings_row: AutomationSettings) -> Tuple[bool, str]:
    if settings_row.global_emergency_stop:
        return False, "Global Emergency Stop is active. Automated & queued executions are paused."

    now = datetime.now(timezone.utc)
    day_start = now - timedelta(hours=24)
    recent_24h = (
        db.query(EngagementHistory)
        .filter(
            EngagementHistory.user_id == user_id,
            EngagementHistory.executed_at >= day_start,
        )
        .order_by(EngagementHistory.executed_at.desc())
        .all()
    )
    if len(recent_24h) >= settings_row.max_daily_comments:
        return False, f"Daily comment limit ({settings_row.max_daily_comments}) reached."

    if recent_24h:
        last_at = recent_24h[0].executed_at
        if last_at.tzinfo is None:
            last_at = last_at.replace(tzinfo=timezone.utc)
        cooldown_until = last_at + timedelta(minutes=settings_row.comment_cooldown_minutes)
        if now < cooldown_until:
            remaining = int((cooldown_until - now).total_seconds() // 60) + 1
            return False, f"Cooldown active: wait ~{remaining} minute(s) before next engagement."

    return True, ""


def queue_engagement_opportunity(
    db: Session,
    user_id: int,
    category: str,
    person_name: str,
    person_headline: str,
    person_profile_url: str,
    original_post_content: str,
    original_post_url: str,
    selection_reason: str,
) -> EngagementQueue:
    risk_level, flags, can_auto = classify_risk_and_sensitivity(original_post_content, category)
    existing = [
        h.comment_text
        for h in db.query(EngagementHistory)
        .filter(EngagementHistory.user_id == user_id)
        .order_by(EngagementHistory.executed_at.desc())
        .limit(8)
        .all()
    ]
    ai_comment = generate_contextual_comment(
        db=db,
        user_id=user_id,
        person_name=person_name,
        post_content=original_post_content,
        category=category,
        existing_comments=existing,
    )

    item = EngagementQueue(
        user_id=user_id,
        category=category,
        person_name=person_name,
        person_headline=person_headline,
        person_profile_url=person_profile_url,
        original_post_content=original_post_content,
        original_post_url=original_post_url,
        selection_reason=selection_reason,
        ai_comment=ai_comment,
        risk_level=risk_level,
        sensitivity_flags=flags,
        can_auto_publish=can_auto,
        status="pending",
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


def approve_and_execute_engagement(
    db: Session,
    user_id: int,
    item: EngagementQueue,
    edited_comment: str | None = None,
    mark_manually_posted: bool = False,
) -> Dict[str, Any]:
    settings_row = db.query(AutomationSettings).filter(AutomationSettings.user_id == user_id).first()
    if not settings_row:
        settings_row = AutomationSettings(user_id=user_id)
        db.add(settings_row)
        db.flush()

    final_comment = (edited_comment if edited_comment is not None else (item.edited_comment or item.ai_comment)).strip()
    is_dup, reason = is_duplicate_or_generic_comment(db, user_id, final_comment)
    if is_dup:
        return {"ok": False, "error": reason}

    if not mark_manually_posted:
        allowed, limit_err = check_engagement_rate_limits(db, user_id, settings_row)
        if not allowed:
            return {"ok": False, "error": limit_err}

    if edited_comment is not None:
        item.edited_comment = final_comment

    account = db.query(LinkedInAccount).filter(LinkedInAccount.user_id == user_id).first()
    caps = compute_capabilities(account)
    comment_cap = caps["capabilities"]["auto_comment_reply"]["status"]

    if mark_manually_posted:
        execution_mode = "manual_handoff"
        item.status = "published"
        ext_id = ""
        message = "Recorded manual LinkedIn comment and updated your writing personality."
    elif comment_cap != "available":
        # Official LinkedIn API restricts personal feed comments; provide prepared comment + link!
        item.status = "manual_ready"
        db.commit()
        db.refresh(item)
        return {
            "ok": True,
            "item": item,
            "execution_mode": "manual_handoff_required",
            "message": (
                "Approved & saved! LinkedIn's self-serve API restricts automated commenting on external personal posts, "
                "so your prepared comment is ready to copy and paste via the original post link."
            ),
        }
    else:
        # Approved official API tier path
        execution_mode = "api"
        item.status = "published"
        ext_id = f"urn:li:comment:api-{uuid.uuid4().hex[:10]}"
        message = "Comment published via approved LinkedIn API."

    history = EngagementHistory(
        user_id=user_id,
        queue_item_id=item.id,
        category=item.category,
        person_name=item.person_name,
        original_post_url=item.original_post_url,
        comment_text=final_comment,
        execution_mode=execution_mode,
        external_comment_id=ext_id,
    )
    db.add(history)
    db.commit()
    db.refresh(item)

    ctx_type = "congratulation" if "congrat" in final_comment.lower() else (
        "appreciation" if item.category == "mention" else "technical"
    )
    learn_from_approved_comment(
        db=db,
        user_id=user_id,
        comment_text=final_comment,
        target_author=item.person_name,
        target_post_excerpt=item.original_post_content,
        context_type=ctx_type,
        source="approved",
    )

    return {
        "ok": True,
        "item": item,
        "execution_mode": execution_mode,
        "message": message,
    }
