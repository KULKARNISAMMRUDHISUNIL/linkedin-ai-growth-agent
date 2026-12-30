from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class User(Base, TimestampMixin):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    profile: Mapped[Optional["UserProfile"]] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    linkedin_account: Mapped[Optional["LinkedInAccount"]] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    writing_personality: Mapped[Optional["WritingPersonality"]] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    automation_settings: Mapped[Optional["AutomationSettings"]] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )


class UserProfile(Base, TimestampMixin):
    __tablename__ = "user_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True)
    headline: Mapped[str] = mapped_column(String(240), default="Software & AI Engineer", nullable=False)
    bio: Mapped[str] = mapped_column(Text, default="", nullable=False)
    location: Mapped[str] = mapped_column(String(120), default="Bengaluru, India", nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata", nullable=False)
    industry: Mapped[str] = mapped_column(String(120), default="Artificial Intelligence & Software", nullable=False)
    current_role: Mapped[str] = mapped_column(String(160), default="AI Product Engineer", nullable=False)
    avatar_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)

    user: Mapped["User"] = relationship(back_populates="profile")


class LinkedInAccount(Base, TimestampMixin):
    __tablename__ = "linkedin_accounts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True)
    member_urn: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    display_name: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    email: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    profile_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    headline: Mapped[str] = mapped_column(String(240), default="", nullable=False)
    avatar_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    connection_mode: Mapped[str] = mapped_column(String(32), default="disconnected", nullable=False)  # oauth | demo | disconnected
    scopes: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    access_token_enc: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    refresh_token_enc: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    token_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    capabilities_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    last_synced_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    user: Mapped["User"] = relationship(back_populates="linkedin_account")


class WritingPersonality(Base, TimestampMixin):
    __tablename__ = "writing_personalities"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True)
    writing_personality: Mapped[str] = mapped_column(Text, default="", nullable=False)
    preferred_tone: Mapped[str] = mapped_column(String(120), default="Insightful, grounded, conversational", nullable=False)
    vocabulary_preferences: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    common_expressions: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    typical_post_structure: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    commenting_personality: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    topics_of_interest: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    avoided_expressions: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    opening_hooks: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    emoji_usage: Mapped[str] = mapped_column(String(64), default="minimal (0-2 functional emojis)", nullable=False)
    avg_post_length: Mapped[int] = mapped_column(Integer, default=165, nullable=False)
    avg_paragraph_length: Mapped[int] = mapped_column(Integer, default=24, nullable=False)
    hashtag_style: Mapped[str] = mapped_column(String(120), default="2-4 focused technical tags at footer", nullable=False)
    style_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    samples_analyzed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_trained_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    user: Mapped["User"] = relationship(back_populates="writing_personality")


class HistoricalPost(Base, TimestampMixin):
    __tablename__ = "historical_posts"
    __table_args__ = (Index("ix_historical_posts_user_posted", "user_id", "posted_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    linkedin_post_urn: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    topic: Mapped[str] = mapped_column(String(120), default="General", nullable=False)
    content_format: Mapped[str] = mapped_column(String(48), default="text", nullable=False)
    posted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    likes_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    comments_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    reposts_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    impressions_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    source: Mapped[str] = mapped_column(String(32), default="import", nullable=False)  # api | import | demo | published
    embedding_json: Mapped[Optional[List[float]]] = mapped_column(JSON, nullable=True)


class HistoricalComment(Base, TimestampMixin):
    __tablename__ = "historical_comments"
    __table_args__ = (Index("ix_historical_comments_user_date", "user_id", "commented_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    target_author: Mapped[str] = mapped_column(String(160), nullable=False)
    target_post_excerpt: Mapped[str] = mapped_column(Text, default="", nullable=False)
    comment_text: Mapped[str] = mapped_column(Text, nullable=False)
    context_type: Mapped[str] = mapped_column(String(48), default="technical", nullable=False)
    commented_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    source: Mapped[str] = mapped_column(String(32), default="import", nullable=False)
    embedding_json: Mapped[Optional[List[float]]] = mapped_column(JSON, nullable=True)


class NetworkRelationship(Base, TimestampMixin):
    __tablename__ = "network_relationships"
    __table_args__ = (Index("ix_network_user_strength", "user_id", "relationship_strength"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    person_name: Mapped[str] = mapped_column(String(160), nullable=False)
    profile_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    headline: Mapped[str] = mapped_column(String(240), default="", nullable=False)
    company: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    relationship_strength: Mapped[float] = mapped_column(Float, default=50.0, nullable=False)
    interactions_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    mutual_engagements: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    content_categories: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    recent_post_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    recent_post_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    last_interacted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)


class ContentDraft(Base, TimestampMixin):
    __tablename__ = "content_drafts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic: Mapped[str] = mapped_column(String(255), nullable=False)
    context_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    approach: Mapped[str] = mapped_column(String(32), default="storytelling", nullable=False)  # professional | storytelling | creative
    hook: Mapped[str] = mapped_column(Text, default="", nullable=False)
    body: Mapped[str] = mapped_column(Text, default="", nullable=False)
    cta: Mapped[str] = mapped_column(Text, default="", nullable=False)
    hashtags: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    full_content: Mapped[str] = mapped_column(Text, nullable=False)
    media_urls: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    image_analysis_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    follow_up_questions: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="draft", nullable=False)  # draft | ready | archived


class ScheduledPost(Base, TimestampMixin):
    __tablename__ = "scheduled_posts"
    __table_args__ = (
        Index("ix_scheduled_due", "status", "scheduled_for_utc"),
        UniqueConstraint("user_id", "idempotency_key", name="uq_scheduled_user_idempotency"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    draft_id: Mapped[Optional[int]] = mapped_column(ForeignKey("content_drafts.id", ondelete="SET NULL"), nullable=True)
    topic: Mapped[str] = mapped_column(String(255), default="General", nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    media_urls: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    scheduled_for_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata", nullable=False)
    require_final_approval: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_approved: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="scheduled", nullable=False)
    retry_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_error: Mapped[str] = mapped_column(Text, default="", nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(120), nullable=False)
    published_post_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)


class PublishedPost(Base, TimestampMixin):
    __tablename__ = "published_posts"
    __table_args__ = (Index("ix_published_user_date", "user_id", "published_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    scheduled_post_id: Mapped[Optional[int]] = mapped_column(ForeignKey("scheduled_posts.id", ondelete="SET NULL"), nullable=True)
    linkedin_post_id: Mapped[str] = mapped_column(String(180), nullable=False)
    linkedin_post_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    topic: Mapped[str] = mapped_column(String(255), default="General", nullable=False)
    content_format: Mapped[str] = mapped_column(String(48), default="text", nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    media_urls: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    impressions: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    reactions: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    comments_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    reposts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    metrics_source: Mapped[str] = mapped_column(String(32), default="actual", nullable=False)  # actual | manual | estimated


class EngagementQueue(Base, TimestampMixin):
    __tablename__ = "engagement_queue"
    __table_args__ = (Index("ix_engagement_user_status", "user_id", "status"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    category: Mapped[str] = mapped_column(String(32), nullable=False)  # mention | frequent_connection | industry
    person_name: Mapped[str] = mapped_column(String(160), nullable=False)
    person_headline: Mapped[str] = mapped_column(String(240), default="", nullable=False)
    person_profile_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    original_post_content: Mapped[str] = mapped_column(Text, nullable=False)
    original_post_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    selection_reason: Mapped[str] = mapped_column(Text, nullable=False)
    ai_comment: Mapped[str] = mapped_column(Text, nullable=False)
    edited_comment: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    risk_level: Mapped[str] = mapped_column(String(16), default="low", nullable=False)  # low | medium | high
    sensitivity_flags: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    can_auto_publish: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)  # pending | approved | published | manual_ready | ignored | failed


class EngagementHistory(Base, TimestampMixin):
    __tablename__ = "engagement_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    queue_item_id: Mapped[Optional[int]] = mapped_column(ForeignKey("engagement_queue.id", ondelete="SET NULL"), nullable=True)
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    person_name: Mapped[str] = mapped_column(String(160), nullable=False)
    original_post_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    comment_text: Mapped[str] = mapped_column(Text, nullable=False)
    execution_mode: Mapped[str] = mapped_column(String(32), default="manual_handoff", nullable=False)  # api | manual_handoff | simulated
    external_comment_id: Mapped[str] = mapped_column(String(180), default="", nullable=False)
    executed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ContentIdea(Base, TimestampMixin):
    __tablename__ = "content_ideas"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(48), default="technical_learning", nullable=False)
    why_relevant: Mapped[str] = mapped_column(Text, nullable=False)
    suggested_hook: Mapped[str] = mapped_column(Text, nullable=False)
    storytelling_angle: Mapped[str] = mapped_column(Text, nullable=False)
    reading_links: Mapped[List[Dict[str, str]]] = mapped_column(JSON, default=list, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="active", nullable=False)  # active | used | dismissed


class KnowledgeBaseEntry(Base, TimestampMixin):
    __tablename__ = "knowledge_base"
    __table_args__ = (Index("ix_kb_user_type", "user_id", "entry_type"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    entry_type: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    organization: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    date_range: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    outcomes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    tags: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)


class AnalyticsSnapshot(Base, TimestampMixin):
    __tablename__ = "analytics_snapshots"
    __table_args__ = (Index("ix_analytics_user_date", "user_id", "snapshot_date"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    snapshot_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    period_type: Mapped[str] = mapped_column(String(24), default="weekly", nullable=False)  # daily | weekly | monthly
    followers_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    profile_views: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    impressions: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    reactions: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    comments: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    reposts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    posts_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    engagement_rate: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    data_source: Mapped[str] = mapped_column(String(24), default="estimated", nullable=False)  # actual | manual | estimated


class Notification(Base, TimestampMixin):
    __tablename__ = "notifications"
    __table_args__ = (Index("ix_notifications_user_read", "user_id", "is_read"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    notification_type: Mapped[str] = mapped_column(String(48), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    action_url: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    metadata_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class AutomationSettings(Base, TimestampMixin):
    __tablename__ = "automation_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True)
    engagement_mode: Mapped[str] = mapped_column(String(24), default="approval", nullable=False)  # suggest | approval | limited_auto
    global_emergency_stop: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    default_timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata", nullable=False)
    inactivity_threshold_days: Mapped[int] = mapped_column(Integer, default=7, nullable=False)
    reminder_cooldown_hours: Mapped[int] = mapped_column(Integer, default=48, nullable=False)
    max_daily_comments: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    comment_cooldown_minutes: Mapped[int] = mapped_column(Integer, default=15, nullable=False)
    auto_publish_scheduled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    auto_approve_low_risk_mentions: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    monitored_topics: Mapped[List[str]] = mapped_column(
        JSON,
        default=lambda: [
            "Artificial Intelligence",
            "Software Development",
            "Web Development",
            "UI/UX Design",
            "Robotics and Embedded Systems",
            "Engineering",
            "Student Leadership",
            "Technology Events",
            "Innovation and Entrepreneurship",
        ],
        nullable=False,
    )
    last_inactivity_reminder_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    user: Mapped["User"] = relationship(back_populates="automation_settings")


class AIInteractionHistory(Base, TimestampMixin):
    __tablename__ = "ai_interaction_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    interaction_type: Mapped[str] = mapped_column(String(64), nullable=False)
    prompt_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    response_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    model_used: Mapped[str] = mapped_column(String(80), default="local-heuristic", nullable=False)
    tokens_estimate: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    __table_args__ = (Index("ix_audit_user_created", "user_id", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    resource_type: Mapped[str] = mapped_column(String(64), nullable=False)
    resource_id: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    details_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    ip_address: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
