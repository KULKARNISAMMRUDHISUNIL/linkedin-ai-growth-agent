import React, { useState } from "react";
import { ArrowUp, Upload } from "lucide-react";
import { Button, Notice, PageHeader } from "../components/ui";
import { api, formatZonedDateTime } from "../lib/api";
import { NavPage, OverviewData } from "../types";

function greetingForNow(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

function KpiTile({ label, value, detail }: { label: string; value: React.ReactNode; detail: React.ReactNode }) {
  return (
    <div className="surface-card p-5">
      <div className="text-xs text-[var(--text-secondary)]">{label}</div>
      <div className="mt-1 text-[32px] font-semibold tabular-nums leading-tight tracking-[-0.03em]">{value}</div>
      <div className="mt-1 text-xs tabular-nums text-[var(--text-secondary)]">{detail}</div>
    </div>
  );
}

interface OverviewPageProps {
  data: OverviewData;
  onNavigate: (page: NavPage, prefillTopic?: string) => void;
  onRefresh: () => void;
}

export function OverviewPage({ data, onNavigate, onRefresh }: OverviewPageProps) {
  const { kpis, linkedin, notifications, ai_recommendations, top_ideas, upcoming_posts } = data;
  const [connectErr, setConnectErr] = useState("");
  const [prompt, setPrompt] = useState("");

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

  function handlePromptSubmit(e: React.FormEvent) {
    e.preventDefault();
    onNavigate("create", prompt.trim() || undefined);
  }

  const statusPillClass = "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium";

  return (
    <div className="space-y-8">
      <PageHeader title={`${greetingForNow()}, ${data.user.full_name.split(" ")[0]}.`}>
        <Button variant="ghost" className="-ml-4 sm:ml-0" onClick={() => onNavigate("personality")}>
          <Upload className="h-4 w-4" /> Import LinkedIn data
        </Button>
        {isConnected ? (
          <span className={`${statusPillClass} text-[var(--text-secondary)]`}>
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-500" />
            Connected as {linkedin.display_name}
          </span>
        ) : (
          <Button onClick={handleQuickConnect}>
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-amber-500" />
            Connect LinkedIn
          </Button>
        )}
      </PageHeader>

      {connectErr && <Notice kind="error">{connectErr}</Notice>}

      <form
        onSubmit={handlePromptSubmit}
        className="surface-card flex items-center gap-2 p-2 pl-4 sm:p-2.5 sm:pl-5 focus-within:outline-2 focus-within:outline-accent"
      >
        <input
          type="text"
          aria-label="What would you like to share today?"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="What would you like to share today?"
          className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none placeholder:text-[var(--text-secondary)] sm:text-[19px]"
        />
        <Button variant="primary" type="submit" aria-label="Start writing" className="h-11 w-11 p-0">
          <ArrowUp className="h-5 w-5" />
        </Button>
      </form>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiTile
          label="Posts published"
          value={kpis.total_posts_published.toLocaleString()}
          detail={`${kpis.upcoming_scheduled_count} scheduled`}
        />
        <KpiTile
          label="Awaiting reply"
          value={(kpis.pending_replies + kpis.pending_comments).toLocaleString()}
          detail={`${kpis.pending_replies} mentions · ${kpis.pending_comments} comments`}
        />
        <KpiTile
          label="Recent impressions"
          value={kpis.recent_impressions.toLocaleString()}
          detail={`${kpis.engagement_rate}% engagement`}
        />
        <KpiTile
          label="Followers"
          value={kpis.followers_count.toLocaleString()}
          detail={
            <>
              {kpis.follower_growth !== 0 && `${kpis.follower_growth > 0 ? "+" : ""}${kpis.follower_growth} · `}
              {kpis.posting_streak_weeks}w streak ·{" "}
              {kpis.days_since_last_post >= 999 ? "no posts yet" : `last post ${kpis.days_since_last_post}d ago`}
            </>
          }
        />
      </div>

      {notifications.length > 0 && (
        <section className="surface-card min-w-0 p-6">
          <h2 className="text-[17px] font-semibold tracking-tight">Reminders</h2>
          <ul className="mt-2 divide-y divide-[var(--border-subtle)]">
            {notifications.map((n) => (
              <li key={n.id} className="flex flex-col gap-3 py-4 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-sm font-medium">{n.title}</div>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{n.message}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button size="sm" onClick={() => onNavigate(n.action_url.includes("ideas") ? "ideas" : "create")}>
                    Take Action
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => markRead(n.id)}>
                    Dismiss
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="surface-card min-w-0 p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[17px] font-semibold tracking-tight">Recommended</h2>
            <button
              type="button"
              onClick={() => onNavigate("ideas")}
              className="cursor-pointer text-xs text-link hover:underline"
            >
              All ideas
            </button>
          </div>
          {ai_recommendations.length === 0 && top_ideas.length === 0 ? (
            <div className="flex flex-col items-center gap-4 px-4 py-10 text-center text-sm text-[var(--text-secondary)]">
              Import your LinkedIn data or add projects to your Knowledge Base to get personal ideas.
              <Button onClick={() => onNavigate("kb")}>Open Knowledge Base</Button>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-[var(--border-subtle)]">
              {ai_recommendations.map((rec, i) => (
                <li key={`rec-${i}`} className="py-3.5 text-sm leading-relaxed last:pb-0">
                  {rec}
                </li>
              ))}
              {top_ideas.map((idea) => (
                <li key={idea.id} className="flex items-center justify-between gap-4 py-3.5 last:pb-0">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{idea.topic}</div>
                    <div className="truncate text-xs text-[var(--text-secondary)]">{idea.suggested_hook}</div>
                  </div>
                  <Button size="sm" onClick={() => onNavigate("create", idea.topic)}>
                    Draft
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="surface-card min-w-0 p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[17px] font-semibold tracking-tight">Upcoming</h2>
            <button
              type="button"
              onClick={() => onNavigate("calendar")}
              className="cursor-pointer text-xs text-link hover:underline"
            >
              Open calendar
            </button>
          </div>
          {upcoming_posts.length === 0 ? (
            <div className="flex flex-col items-center gap-4 px-4 py-10 text-center text-sm text-[var(--text-secondary)]">
              Nothing scheduled yet.
              <Button onClick={() => onNavigate("create")}>Create a Post</Button>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-[var(--border-subtle)]">
              {upcoming_posts.map((post) => (
                <li key={post.id} className="flex items-center justify-between gap-4 py-3.5 last:pb-0">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{post.topic}</div>
                    <div className="text-xs tabular-nums text-[var(--text-secondary)]">
                      {formatZonedDateTime(post.scheduled_for_utc, post.timezone)} ({post.timezone})
                    </div>
                  </div>
                  <span className="shrink-0 text-xs capitalize text-[var(--text-secondary)]">
                    {post.status.replace("_", " ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
