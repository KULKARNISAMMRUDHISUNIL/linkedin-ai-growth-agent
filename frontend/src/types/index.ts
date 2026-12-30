export type NavPage =
  | "overview"
  | "create"
  | "calendar"
  | "engagement"
  | "network"
  | "ideas"
  | "analytics"
  | "personality"
  | "kb"
  | "settings";

export interface CapabilityEntry {
  status: "available" | "simulated" | "restricted" | "manual_fallback" | "unavailable";
  reason: string;
}

export interface OverviewData {
  user: {
    id: number;
    email: string;
    full_name: string;
    headline: string;
    timezone: string;
    location: string;
  };
  linkedin: {
    connection_mode: "oauth" | "demo" | "disconnected";
    display_name: string;
    headline: string;
    scopes: string[];
    capabilities: Record<string, CapabilityEntry>;
  };
  global_emergency_stop: boolean;
  engagement_mode: "suggest" | "approval" | "limited_auto";
  kpis: {
    total_posts_published: number;
    upcoming_scheduled_count: number;
    pending_comments: number;
    pending_replies: number;
    posting_streak_weeks: number;
    days_since_last_post: number;
    recent_impressions: number;
    engagement_rate: number;
    followers_count: number;
    follower_growth: number;
    has_estimated_data: boolean;
  };
  ai_recommendations: string[];
  notifications: Array<{
    id: number;
    type: string;
    title: string;
    message: string;
    action_url: string;
    is_read: boolean;
    created_at: string;
  }>;
  top_ideas: Array<{
    id: number;
    topic: string;
    category: string;
    suggested_hook: string;
  }>;
  upcoming_posts: Array<{
    id: number;
    topic: string;
    scheduled_for_utc: string;
    timezone: string;
    status: string;
  }>;
}

export interface PostApproach {
  approach: "professional" | "storytelling" | "creative";
  label: string;
  hook: string;
  body: string;
  cta: string;
  hashtags: string[];
  full_content: string;
}
