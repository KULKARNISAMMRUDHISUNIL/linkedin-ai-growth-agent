from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.models.entities import (
    AnalyticsSnapshot,
    AutomationSettings,
    ContentIdea,
    HistoricalPost,
    KnowledgeBaseEntry,
    Notification,
    PublishedPost,
    UserProfile,
)

ENGAGEMENT_RATE_FORMULA = "((Reactions + Comments + Reposts) / Impressions) * 100"


def compute_engagement_rate(impressions: int, reactions: int, comments: int, reposts: int) -> float:
    if impressions <= 0:
        return 0.0
    return round(((reactions + comments + reposts) / impressions) * 100.0, 2)


def _ensure_aware(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def build_analytics_dashboard(db: Session, user_id: int) -> Dict[str, Any]:
    snapshots = (
        db.query(AnalyticsSnapshot)
        .filter(AnalyticsSnapshot.user_id == user_id)
        .order_by(AnalyticsSnapshot.snapshot_date.asc())
        .all()
    )
    published = (
        db.query(PublishedPost)
        .filter(PublishedPost.user_id == user_id)
        .order_by(PublishedPost.published_at.desc())
        .all()
    )
    historical = (
        db.query(HistoricalPost)
        .filter(HistoricalPost.user_id == user_id)
        .order_by(HistoricalPost.posted_at.desc())
        .all()
    )
    profile = db.query(UserProfile).filter(UserProfile.user_id == user_id).first()
    tz_name = profile.timezone if profile else "Asia/Kolkata"

    # Combine published + historical posts into unified post records (avoiding double-counting URNs)
    seen_urns = set()
    all_posts: List[Dict[str, Any]] = []
    for p in published:
        seen_urns.add(p.linkedin_post_id)
        er = compute_engagement_rate(p.impressions, p.reactions, p.comments_count, p.reposts)
        all_posts.append(
            {
                "id": f"pub-{p.id}",
                "topic": p.topic,
                "format": p.content_format,
                "excerpt": p.content[:140],
                "posted_at": _ensure_aware(p.published_at),
                "impressions": p.impressions,
                "reactions": p.reactions,
                "comments": p.comments_count,
                "reposts": p.reposts,
                "engagement_rate": er,
                "data_source": "estimated" if p.is_simulated else p.metrics_source,
            }
        )
    for h in historical:
        if h.linkedin_post_urn and h.linkedin_post_urn in seen_urns:
            continue
        er = compute_engagement_rate(
            h.impressions_count, h.likes_count, h.comments_count, h.reposts_count
        )
        all_posts.append(
            {
                "id": f"hist-{h.id}",
                "topic": h.topic,
                "format": h.content_format,
                "excerpt": h.content[:140],
                "posted_at": _ensure_aware(h.posted_at),
                "impressions": h.impressions_count,
                "reactions": h.likes_count,
                "comments": h.comments_count,
                "reposts": h.reposts_count,
                "engagement_rate": er,
                "data_source": "estimated" if h.source == "demo" else "actual",
            }
        )

    total_impressions = sum(p["impressions"] for p in all_posts)
    total_reactions = sum(p["reactions"] for p in all_posts)
    total_comments = sum(p["comments"] for p in all_posts)
    total_reposts = sum(p["reposts"] for p in all_posts)
    overall_er = compute_engagement_rate(
        total_impressions, total_reactions, total_comments, total_reposts
    )

    # Period comparison (last 30 days vs previous 30 days)
    now = datetime.now(timezone.utc)
    recent_cut = now - timedelta(days=30)
    prev_cut = now - timedelta(days=60)
    recent_posts = [p for p in all_posts if p["posted_at"] >= recent_cut]
    prev_posts = [p for p in all_posts if prev_cut <= p["posted_at"] < recent_cut]

    recent_imp = sum(p["impressions"] for p in recent_posts)
    prev_imp = sum(p["impressions"] for p in prev_posts)
    imp_delta_pct = (
        round(((recent_imp - prev_imp) / prev_imp) * 100.0, 1) if prev_imp > 0 else 0.0
    )

    recent_er = compute_engagement_rate(
        recent_imp,
        sum(p["reactions"] for p in recent_posts),
        sum(p["comments"] for p in recent_posts),
        sum(p["reposts"] for p in recent_posts),
    )
    prev_er = compute_engagement_rate(
        prev_imp,
        sum(p["reactions"] for p in prev_posts),
        sum(p["comments"] for p in prev_posts),
        sum(p["reposts"] for p in prev_posts),
    )
    er_delta = round(recent_er - prev_er, 2)

    # Performance by topic
    topic_buckets: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    format_buckets: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    hour_buckets: Dict[int, List[Dict[str, Any]]] = defaultdict(list)
    tz = ZoneInfo(tz_name)

    for p in all_posts:
        topic_buckets[p["topic"]].append(p)
        format_buckets[p["format"]].append(p)
        local_hour = p["posted_at"].astimezone(tz).hour
        hour_buckets[local_hour].append(p)

    by_topic = []
    for topic, items in topic_buckets.items():
        imp = sum(i["impressions"] for i in items)
        rx = sum(i["reactions"] for i in items)
        cm = sum(i["comments"] for i in items)
        rp = sum(i["reposts"] for i in items)
        by_topic.append(
            {
                "topic": topic,
                "posts": len(items),
                "avg_impressions": round(imp / len(items)),
                "engagement_rate": compute_engagement_rate(imp, rx, cm, rp),
            }
        )
    by_topic.sort(key=lambda x: x["engagement_rate"], reverse=True)

    by_format = []
    for fmt, items in format_buckets.items():
        imp = sum(i["impressions"] for i in items)
        rx = sum(i["reactions"] for i in items)
        cm = sum(i["comments"] for i in items)
        rp = sum(i["reposts"] for i in items)
        by_format.append(
            {
                "format": fmt,
                "posts": len(items),
                "avg_impressions": round(imp / len(items)),
                "engagement_rate": compute_engagement_rate(imp, rx, cm, rp),
            }
        )

    best_times = []
    for hour, items in sorted(hour_buckets.items()):
        imp = sum(i["impressions"] for i in items)
        rx = sum(i["reactions"] for i in items)
        cm = sum(i["comments"] for i in items)
        rp = sum(i["reposts"] for i in items)
        label = f"{hour % 12 or 12}:00 {'AM' if hour < 12 else 'PM'}"
        best_times.append(
            {
                "time_slot": label,
                "posts": len(items),
                "avg_impressions": round(imp / len(items)),
                "engagement_rate": compute_engagement_rate(imp, rx, cm, rp),
            }
        )
    best_times.sort(key=lambda x: x["engagement_rate"], reverse=True)

    best_posts = [
        {**bp, "posted_at": bp["posted_at"].isoformat()}
        for bp in sorted(all_posts, key=lambda x: x["engagement_rate"], reverse=True)[:5]
    ]

    weekly_series = [
        {
            "date": s.snapshot_date.strftime("%b %d"),
            "period_type": s.period_type,
            "impressions": s.impressions,
            "engagement_rate": s.engagement_rate,
            "followers": s.followers_count,
            "profile_views": s.profile_views,
            "posts_count": s.posts_count,
            "data_source": s.data_source,
        }
        for s in snapshots
    ]

    latest_followers = snapshots[-1].followers_count if snapshots else 0
    prev_followers = snapshots[-2].followers_count if len(snapshots) > 1 else latest_followers
    follower_growth = latest_followers - prev_followers
    latest_views = snapshots[-1].profile_views if snapshots else 0

    # Posting streak (weeks or days since last post)
    sorted_dates = sorted([p["posted_at"] for p in all_posts], reverse=True)
    days_since_last = (now - sorted_dates[0]).days if sorted_dates else 999
    posting_streak_weeks = 0
    if sorted_dates:
        week_starts = {(now - timedelta(days=w * 7)).isocalendar()[:2] for w in range(12)}
        posted_weeks = {d.isocalendar()[:2] for d in sorted_dates}
        for w in range(12):
            wk = (now - timedelta(days=w * 7)).isocalendar()[:2]
            if wk in posted_weeks:
                posting_streak_weeks += 1
            elif w > 0:
                break

    insights: List[str] = []
    if by_topic:
        top_topic = by_topic[0]
        insights.append(
            f"'{top_topic['topic']}' posts lead with a {top_topic['engagement_rate']}% engagement rate across {top_topic['posts']} post(s)."
        )
    if best_times:
        insights.append(
            f"Based on your recorded posts, {best_times[0]['time_slot']} ({tz_name}) shows the strongest engagement ({best_times[0]['engagement_rate']}%)."
        )
    if imp_delta_pct < -10:
        insights.append(
            f"Impressions dipped {abs(imp_delta_pct)}% over the last 30 days vs the prior period. Try pairing a concrete project story with a visual snapshot."
        )
    elif imp_delta_pct > 10:
        insights.append(
            f"Impressions grew +{imp_delta_pct}% over the last 30 days. Maintaining consistent weekly cadence is compounding reach."
        )

    return {
        "engagement_rate_formula": ENGAGEMENT_RATE_FORMULA,
        "summary": {
            "total_posts": len(all_posts),
            "total_impressions": total_impressions,
            "total_reactions": total_reactions,
            "total_comments": total_comments,
            "total_reposts": total_reposts,
            "engagement_rate": overall_er,
            "followers_count": latest_followers,
            "follower_growth": follower_growth,
            "profile_views": latest_views,
            "posting_streak_weeks": posting_streak_weeks,
            "days_since_last_post": days_since_last,
            "impressions_delta_pct": imp_delta_pct,
            "engagement_rate_delta": er_delta,
        },
        "series": weekly_series,
        "by_topic": by_topic,
        "by_format": by_format,
        "best_posting_times": best_times[:4],
        "best_posts": best_posts,
        "ai_insights": insights,
        "has_estimated_data": any(s.data_source == "estimated" for s in snapshots)
        or any(p["data_source"] == "estimated" for p in all_posts),
    }


def evaluate_inactivity_and_growth_alerts(db: Session, user_id: int) -> List[Notification]:
    settings_row = db.query(AutomationSettings).filter(AutomationSettings.user_id == user_id).first()
    if not settings_row:
        return []

    now = datetime.now(timezone.utc)
    if settings_row.last_inactivity_reminder_at:
        last_rem = _ensure_aware(settings_row.last_inactivity_reminder_at)
        if now - last_rem < timedelta(hours=settings_row.reminder_cooldown_hours):
            return []

    dashboard = build_analytics_dashboard(db, user_id)
    summary = dashboard["summary"]
    days_since = summary["days_since_last_post"]
    threshold = settings_row.inactivity_threshold_days

    ideas = (
        db.query(ContentIdea)
        .filter(ContentIdea.user_id == user_id, ContentIdea.status == "active")
        .limit(3)
        .all()
    )
    kb_count = db.query(KnowledgeBaseEntry).filter(KnowledgeBaseEntry.user_id == user_id).count()
    created: List[Notification] = []

    if days_since >= threshold and days_since < 999:
        idea_titles = [i.topic for i in ideas]
        msg = (
            f"You haven't posted on LinkedIn in {days_since} days. Your posting consistency is declining — let's get back on track!"
        )
        if idea_titles:
            msg += f" Suggested next ideas: {'; '.join(idea_titles)}."
        notif = Notification(
            user_id=user_id,
            notification_type="inactivity",
            title=f"Inactivity Reminder ({days_since} days since last post)",
            message=msg,
            action_url="/ideas" if idea_titles else "/create",
            metadata_json={"days_since_last_post": days_since, "suggested_ideas": idea_titles, "kb_entries": kb_count},
        )
        db.add(notif)
        created.append(notif)

    if summary["impressions_delta_pct"] <= -15.0 or summary["engagement_rate_delta"] <= -0.8:
        top_topic = dashboard["by_topic"][0]["topic"] if dashboard["by_topic"] else "technical storytelling"
        notif = Notification(
            user_id=user_id,
            notification_type="engagement_decline",
            title="Engagement & Reach Dip Detected",
            message=(
                f"Your impressions shifted {summary['impressions_delta_pct']}% compared with the prior 30-day period. "
                f"Your '{top_topic}' posts perform strongest — consider sharing a grounded project story or visual walkthrough."
            ),
            action_url="/analytics",
            metadata_json={
                "impressions_delta_pct": summary["impressions_delta_pct"],
                "engagement_rate_delta": summary["engagement_rate_delta"],
            },
        )
        db.add(notif)
        created.append(notif)

    if created:
        settings_row.last_inactivity_reminder_at = now
        db.commit()
        for n in created:
            db.refresh(n)
    return created
