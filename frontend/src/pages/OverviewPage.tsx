import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  Flame,
  Lightbulb,
  Link2,
  MessageSquare,
  PenSquare,
  Sparkles,
  TrendingUp,
  Upload,
  Users,
} from "lucide-react";
import { api, formatZonedDateTime } from "../lib/api";
import { NavPage, OverviewData } from "../types";

interface OverviewPageProps {
  data: OverviewData;
  onNavigate: (page: NavPage, prefillTopic?: string) => void;
  onRefresh: () => void;
}

export function OverviewPage({ data, onNavigate, onRefresh }: OverviewPageProps) {
  const { kpis, linkedin, notifications, ai_recommendations, top_ideas, upcoming_posts } = data;
  const [connectErr, setConnectErr] = useState("");

  async function markRead(id: number) {
    await api.post(`/notifications/${id}/read`);
    onRefresh();
  }

  async function handleQuickConnect() {
    setConnectErr("");
    try {
      const res = await api.get<{ configured: boolean; authorization_url: string | null; message?: string }>(
        "/linkedin/connect-url"
      );
      if (res.configured && res.authorization_url) {
        window.location.href = res.authorization_url;
      } else {
        onNavigate("settings");
      }
    } catch (err) {
      setConnectErr(err instanceof Error ? err.message : "Could not initiate LinkedIn OAuth.");
    }
  }

  const isConnected = linkedin.connection_mode === "oauth";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Welcome back, {data.user.full_name.split(" ")[0]}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            What would you like to talk about today? Your personal growth assistant is ready.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate("create")}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0a66c2] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#004182]"
        >
          <PenSquare className="h-4 w-4" />
          Create a Post
        </button>
      </div>

      {/* LinkedIn Connection Banner */}
      <div className="surface-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-xl ${
              isConnected
                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
            }`}
          >
            {isConnected ? <CheckCircle2 className="h-5 w-5" /> : <Link2 className="h-5 w-5" />}
          </div>
          <div>
            <div className="text-sm font-semibold">
              {isConnected
                ? `Connected to LinkedIn (${linkedin.display_name})`
                : "LinkedIn Account Not Connected Yet"}
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              {isConnected
                ? `Scopes: ${linkedin.scopes.join(", ")} · Engagement Mode: ${data.engagement_mode.replace("_", " ")}`
                : "Connect your real LinkedIn account via OAuth 2.0 to publish posts directly."}
              {data.global_emergency_stop && " · GLOBAL EMERGENCY STOP ACTIVE"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!isConnected && (
            <button
              type="button"
              onClick={handleQuickConnect}
              className="rounded-xl bg-[#0a66c2] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#004182]"
            >
              Connect LinkedIn
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate("personality")}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)]"
          >
            <Upload className="h-3.5 w-3.5" /> Import LinkedIn Export
          </button>
          <button
            type="button"
            onClick={() => onNavigate("settings")}
            className="rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)]"
          >
            App & API Settings
          </button>
        </div>
      </div>

      {connectErr && (
        <div role="alert" className="rounded-xl bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400">
          {connectErr}
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Total Posts Published</span>
            <Sparkles className="h-4 w-4 text-[#0a66c2]" />
          </div>
          <div className="mt-2 text-2xl font-bold">{kpis.total_posts_published}</div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {kpis.upcoming_scheduled_count} upcoming scheduled
          </div>
        </div>

        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Pending Engagement</span>
            <MessageSquare className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-bold">
            {kpis.pending_replies + kpis.pending_comments}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {kpis.pending_replies} mentions · {kpis.pending_comments} comments
          </div>
        </div>

        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Recent Impressions</span>
            <TrendingUp className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold">
            {kpis.recent_impressions.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            Engagement rate: <span className="font-semibold">{kpis.engagement_rate}%</span>
          </div>
        </div>

        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Followers & Streak</span>
            <Users className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold">{kpis.followers_count.toLocaleString()}</span>
            {kpis.follower_growth !== 0 && (
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {kpis.follower_growth > 0 ? `+${kpis.follower_growth}` : kpis.follower_growth}
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-1 text-xs text-[var(--text-secondary)]">
            <Flame className="h-3.5 w-3.5 text-orange-500" />
            <span>
              {kpis.posting_streak_weeks}w streak ·{" "}
              {kpis.days_since_last_post >= 999
                ? "No posts recorded yet"
                : `${kpis.days_since_last_post}d since last post`}
            </span>
          </div>
        </div>
      </div>

      {/* Notifications */}
      {notifications.length > 0 && (
        <section className="surface-card p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Bell className="h-4 w-4 text-amber-500" />
            Smart Reminders & Growth Alerts
          </h2>
          <div className="mt-3 space-y-2.5">
            {notifications.map((n) => (
              <div
                key={n.id}
                className="subtle-panel flex flex-col gap-2 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <div>
                    <div className="text-sm font-semibold">{n.title}</div>
                    <p className="text-xs text-[var(--text-secondary)]">{n.message}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate(n.action_url.includes("ideas") ? "ideas" : "create")}
                    className="rounded-lg bg-[#0a66c2] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#004182]"
                  >
                    Take Action
                  </button>
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs hover:bg-[var(--bg-surface)]"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="surface-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Lightbulb className="h-4 w-4 text-[#0a66c2]" />
              AI Recommendations & Next Post Ideas
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("ideas")}
              className="text-xs font-medium text-[#0a66c2] hover:underline"
            >
              All ideas
            </button>
          </div>
          {ai_recommendations.length === 0 && top_ideas.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
              Import your LinkedIn data export or add projects to your Knowledge Base, then generate personalized post ideas.
            </div>
          ) : (
            <>
              <ul className="mt-3 space-y-2">
                {ai_recommendations.map((rec, i) => (
                  <li key={i} className="subtle-panel px-3.5 py-2.5 text-xs leading-relaxed">
                    {rec}
                  </li>
                ))}
              </ul>
              <div className="mt-4 space-y-2">
                {top_ideas.map((idea) => (
                  <div
                    key={idea.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3"
                  >
                    <div className="min-w-0 pr-3">
                      <div className="truncate text-sm font-medium">{idea.topic}</div>
                      <div className="truncate text-xs text-[var(--text-secondary)]">
                        Hook: {idea.suggested_hook}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate("create", idea.topic)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
                    >
                      Draft <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="surface-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <CalendarClock className="h-4 w-4 text-emerald-500" />
              Upcoming Scheduled Posts
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("calendar")}
              className="text-xs font-medium text-[#0a66c2] hover:underline"
            >
              Open calendar
            </button>
          </div>
          {upcoming_posts.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
              No scheduled posts queued yet. Create one to build your posting cadence.
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              {upcoming_posts.map((post) => (
                <div
                  key={post.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3"
                >
                  <div className="min-w-0 pr-3">
                    <div className="truncate text-sm font-medium">{post.topic}</div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {formatZonedDateTime(post.scheduled_for_utc, post.timezone)} ({post.timezone})
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#0a66c2]/12 px-2.5 py-0.5 text-[11px] font-medium capitalize text-[#0a66c2] dark:text-sky-400">
                    {post.status.replace("_", " ")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
