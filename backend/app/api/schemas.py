from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=4, max_length=255)
    full_name: str = Field(..., min_length=2, max_length=160)
    password: str = Field(..., min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: str
    password: str


class IntegrationsConfigRequest(BaseModel):
    linkedin_client_id: Optional[str] = None
    linkedin_client_secret: Optional[str] = None
    linkedin_redirect_uri: Optional[str] = None
    linkedin_scopes: Optional[str] = None
    gemini_api_key: Optional[str] = None


class ImportPostsRequest(BaseModel):
    posts: List[Dict[str, Any]]


class ImportCommentsRequest(BaseModel):
    comments: List[Dict[str, Any]]


class GeneratePostRequest(BaseModel):
    topic: str = Field(..., min_length=2, max_length=255)
    context_notes: str = ""
    media_urls: List[str] = Field(default_factory=list)
    analyze_images: bool = True


class RefinePostRequest(BaseModel):
    content: str = Field(..., min_length=5)
    action: str = Field(..., pattern="^(regenerate|shorten|expand|tone_shift)$")
    target_tone: str = ""
    instruction: str = ""


class SaveDraftRequest(BaseModel):
    topic: str
    context_notes: str = ""
    approach: str = "storytelling"
    hook: str = ""
    body: str = ""
    cta: str = ""
    hashtags: List[str] = Field(default_factory=list)
    full_content: str
    media_urls: List[str] = Field(default_factory=list)
    status: str = "draft"


class PublishNowRequest(BaseModel):
    topic: str = "General"
    content: str = Field(..., min_length=3)
    media_urls: List[str] = Field(default_factory=list)
    draft_id: Optional[int] = None


class SchedulePostRequest(BaseModel):
    topic: str = "General"
    content: str = Field(..., min_length=3)
    media_urls: List[str] = Field(default_factory=list)
    scheduled_for_iso: str
    timezone: str = "Asia/Kolkata"
    require_final_approval: bool = True
    is_approved: bool = True
    draft_id: Optional[int] = None
    idempotency_key: Optional[str] = None


class UpdateScheduledPostRequest(BaseModel):
    content: Optional[str] = None
    scheduled_for_iso: Optional[str] = None
    timezone: Optional[str] = None
    require_final_approval: Optional[bool] = None
    is_approved: Optional[bool] = None
    status: Optional[str] = None


class UpdatePostMetricsRequest(BaseModel):
    impressions: int = Field(..., ge=0)
    reactions: int = Field(..., ge=0)
    comments_count: int = Field(..., ge=0)
    reposts: int = Field(..., ge=0)
    metrics_source: str = Field(default="manual", pattern="^(actual|manual|estimated)$")


class CreateEngagementOpportunityRequest(BaseModel):
    category: str = Field(..., pattern="^(mention|frequent_connection|industry)$")
    person_name: str = Field(..., min_length=2, max_length=160)
    person_headline: str = ""
    person_profile_url: str = ""
    original_post_content: str = Field(..., min_length=10)
    original_post_url: str = ""
    selection_reason: str = "Added manually for personalized reply generation."


class ApproveEngagementRequest(BaseModel):
    edited_comment: Optional[str] = None
    mark_manually_posted: bool = False


class NetworkRelationshipRequest(BaseModel):
    person_name: str = Field(..., min_length=2, max_length=160)
    profile_url: str = ""
    headline: str = ""
    company: str = ""
    relationship_strength: float = Field(default=65.0, ge=0.0, le=100.0)
    content_categories: List[str] = Field(default_factory=list)
    recent_post_summary: str = ""
    recent_post_url: str = ""
    notes: str = ""


class KnowledgeBaseRequest(BaseModel):
    entry_type: str = Field(..., min_length=2, max_length=32)
    title: str = Field(..., min_length=2, max_length=200)
    organization: str = ""
    date_range: str = ""
    description: str = Field(..., min_length=5)
    outcomes: str = ""
    tags: List[str] = Field(default_factory=list)


class UpdatePersonalityRequest(BaseModel):
    preferred_tone: Optional[str] = None
    avoided_expressions: Optional[List[str]] = None
    topics_of_interest: Optional[List[str]] = None
    emoji_usage: Optional[str] = None
    hashtag_style: Optional[str] = None


class UpdateAutomationSettingsRequest(BaseModel):
    engagement_mode: Optional[str] = Field(default=None, pattern="^(suggest|approval|limited_auto)$")
    global_emergency_stop: Optional[bool] = None
    default_timezone: Optional[str] = None
    inactivity_threshold_days: Optional[int] = Field(default=None, ge=1, le=90)
    reminder_cooldown_hours: Optional[int] = Field(default=None, ge=1, le=336)
    max_daily_comments: Optional[int] = Field(default=None, ge=1, le=50)
    comment_cooldown_minutes: Optional[int] = Field(default=None, ge=1, le=240)
    auto_publish_scheduled: Optional[bool] = None
    auto_approve_low_risk_mentions: Optional[bool] = None
    monitored_topics: Optional[List[str]] = None


class EmergencyStopRequest(BaseModel):
    paused: bool
