from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional

from apscheduler.schedulers.background import BackgroundScheduler
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.core.deps import write_audit_log
from app.models.entities import (
    AutomationSettings,
    LinkedInAccount,
    Notification,
    PublishedPost,
    ScheduledPost,
    User,
)
from app.services.linkedin_service import publish_post_to_linkedin
from app.services.personality_service import learn_from_approved_post

scheduler = BackgroundScheduler(timezone="UTC")


def execute_scheduled_post(db: Session, scheduled: ScheduledPost) -> PublishedPost | None:
    account = db.query(LinkedInAccount).filter(LinkedInAccount.user_id == scheduled.user_id).first()
    scheduled.status = "publishing"
    db.commit()

    result = publish_post_to_linkedin(account, scheduled.content, scheduled.media_urls or [])
    if result.get("success"):
        published = PublishedPost(
            user_id=scheduled.user_id,
            scheduled_post_id=scheduled.id,
            linkedin_post_id=result["linkedin_post_id"],
            linkedin_post_url=result.get("linkedin_post_url", ""),
            topic=scheduled.topic,
            content_format="image" if scheduled.media_urls else "text",
            content=scheduled.content,
            media_urls=scheduled.media_urls or [],
            published_at=datetime.now(timezone.utc),
            is_simulated=bool(result.get("is_simulated", False)),
            metrics_source="estimated" if result.get("is_simulated") else "actual",
        )
        db.add(published)
        db.flush()

        scheduled.status = "published"
        scheduled.published_post_id = published.id
        scheduled.last_error = ""

        db.add(
            Notification(
                user_id=scheduled.user_id,
                notification_type="publish_success",
                title="Scheduled post published" + (" (Demo Simulator)" if published.is_simulated else ""),
                message=f"Your post on '{scheduled.topic}' has been published.",
                action_url="/calendar",
                metadata_json={"published_post_id": published.id, "is_simulated": published.is_simulated},
            )
        )
        write_audit_log(
            db,
            scheduled.user_id,
            "scheduled_post_published",
            "published_post",
            published.id,
            {"is_simulated": published.is_simulated, "linkedin_post_id": published.linkedin_post_id},
        )
        db.commit()
        db.refresh(published)

        learn_from_approved_post(
            db=db,
            user_id=scheduled.user_id,
            content=scheduled.content,
            topic=scheduled.topic,
            content_format=published.content_format,
            source="published",
            linkedin_post_urn=published.linkedin_post_id,
        )
        return published

    # Retry with exponential backoff up to 3 attempts
    scheduled.retry_count += 1
    scheduled.last_error = result.get("error", "Unknown publishing error")
    if scheduled.retry_count < 3:
        backoff_mins = 2 ** scheduled.retry_count
        scheduled.scheduled_for_utc = datetime.now(timezone.utc) + timedelta(minutes=backoff_mins)
        scheduled.status = "scheduled"
    else:
        scheduled.status = "failed"
        db.add(
            Notification(
                user_id=scheduled.user_id,
                notification_type="publish_error",
                title="Scheduled post failed to publish",
                message=f"Could not publish '{scheduled.topic}': {scheduled.last_error}",
                action_url="/calendar",
                metadata_json={"scheduled_post_id": scheduled.id},
            )
        )
    write_audit_log(
        db,
        scheduled.user_id,
        "scheduled_post_failed",
        "scheduled_post",
        scheduled.id,
        {"retry_count": scheduled.retry_count, "error": scheduled.last_error},
    )
    db.commit()
    return None


def process_due_scheduled_posts() -> int:
    db: Session = SessionLocal()
    processed = 0
    try:
        now = datetime.now(timezone.utc)
        due_items = (
            db.query(ScheduledPost)
            .filter(
                ScheduledPost.status == "scheduled",
                ScheduledPost.scheduled_for_utc <= now,
            )
            .all()
        )
        for item in due_items:
            settings_row = (
                db.query(AutomationSettings)
                .filter(AutomationSettings.user_id == item.user_id)
                .first()
            )
            if settings_row and settings_row.global_emergency_stop:
                continue
            if item.require_final_approval and not item.is_approved:
                item.status = "awaiting_approval"
                db.commit()
                continue
            execute_scheduled_post(db, item)
            processed += 1
    finally:
        db.close()
    return processed


def run_inactivity_checks_job() -> None:
    from app.services.analytics_service import evaluate_inactivity_and_growth_alerts

    db: Session = SessionLocal()
    try:
        for user in db.query(User).filter(User.is_active == True).all():  # noqa: E712
            evaluate_inactivity_and_growth_alerts(db, user.id)
    finally:
        db.close()


def start_scheduler() -> None:
    if not scheduler.running:
        scheduler.add_job(
            process_due_scheduled_posts,
            "interval",
            seconds=30,
            id="process_due_posts",
            replace_existing=True,
        )
        scheduler.add_job(
            run_inactivity_checks_job,
            "interval",
            minutes=30,
            id="inactivity_and_growth_checks",
            replace_existing=True,
        )
        scheduler.start()


def stop_scheduler() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)
