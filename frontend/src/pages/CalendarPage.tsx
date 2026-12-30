import React, { useEffect, useState } from "react";
import { Calendar, Check, Play, RefreshCw, Trash2, BarChart2 } from "lucide-react";
import { ModalDialog } from "../components/ModalDialog";
import { api, formatZonedDateTime } from "../lib/api";

interface ScheduledItem {
  id: number;
  topic: string;
  content: string;
  media_urls: string[];
  scheduled_for_utc: string;
  timezone: string;
  require_final_approval: boolean;
  is_approved: boolean;
  status: string;
  retry_count: number;
  last_error: string;
}

interface PublishedItem {
  id: number;
  topic: string;
  content: string;
  published_at: string;
  linkedin_post_id: string;
  linkedin_post_url: string;
  is_simulated: boolean;
  impressions: number;
  reactions: number;
  comments_count: number;
  reposts: number;
  metrics_source: string;
}

interface DraftItem {
  id: number;
  topic: string;
  full_content: string;
  updated_at: string;
}

export function CalendarPage({ defaultTimezone }: { defaultTimezone: string }) {
  const [view, setView] = useState<"daily" | "weekly" | "monthly">("weekly");
  const [tab, setTab] = useState<"scheduled" | "published" | "drafts">("scheduled");
  const [timezone, setTimezone] = useState(defaultTimezone || "Asia/Kolkata");
  const [scheduled, setScheduled] = useState<ScheduledItem[]>([]);
  const [published, setPublished] = useState<PublishedItem[]>([]);
  const [drafts, setDrafts] = useState<DraftItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");

  // Edit/Reschedule modal
  const [editing, setEditing] = useState<ScheduledItem | null>(null);
  const [newDt, setNewDt] = useState("");
  const [newContent, setNewContent] = useState("");

  // Metrics update modal
  const [metricPost, setMetricPost] = useState<PublishedItem | null>(null);
  const [imp, setImp] = useState(0);
  const [rx, setRx] = useState(0);
  const [cm, setCm] = useState(0);
  const [rp, setRp] = useState(0);

  async function load() {
    setLoading(true);
    try {
      const res = await api.get<{
        scheduled: ScheduledItem[];
        published: PublishedItem[];
        drafts: DraftItem[];
      }>("/calendar");
      setScheduled(res.scheduled);
      setPublished(res.published);
      setDrafts(res.drafts);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function approveScheduled(id: number) {
    await api.patch(`/calendar/${id}`, { is_approved: true });
    setMsg("Post approved for scheduled publishing.");
    load();
  }

  async function retryPost(id: number) {
    const res = await api.post<{ published: boolean; last_error: string }>(`/calendar/${id}/retry`);
    setMsg(res.published ? "Published successfully!" : `Retry status: ${res.last_error}`);
    load();
  }

  async function cancelPost(id: number) {
    await api.del(`/calendar/${id}`);
    setMsg("Scheduled post cancelled.");
    load();
  }

  async function runDueJobs() {
    const res = await api.post<{ processed: number }>("/calendar/run-due");
    setMsg(`Checked due queue: ${res.processed} post(s) processed.`);
    load();
  }

  async function saveReschedule(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    await api.patch(`/calendar/${editing.id}`, {
      content: newContent,
      scheduled_for_iso: newDt,
      timezone,
    });
    setEditing(null);
    setMsg("Scheduled post updated.");
    load();
  }

  async function saveMetrics(e: React.FormEvent) {
    e.preventDefault();
    if (!metricPost) return;
    await api.patch(`/published/${metricPost.id}/metrics`, {
      impressions: Number(imp),
      reactions: Number(rx),
      comments_count: Number(cm),
      reposts: Number(rp),
      metrics_source: "actual",
    });
    setMetricPost(null);
    setMsg("Actual LinkedIn metrics saved.");
    load();
  }

  const now = Date.now();
  const horizonDays = view === "daily" ? 1 : view === "weekly" ? 7 : 31;
  const filteredScheduled = scheduled.filter((s) => {
    if (s.status === "cancelled" || s.status === "published") return false;
    const diffDays = (new Date(s.scheduled_for_utc).getTime() - now) / (1000 * 60 * 60 * 24);
    return diffDays <= horizonDays;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Content Calendar</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Manage drafts, scheduled queue, published posts, and retries in {timezone}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Calendar timezone"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
          >
            <option value="Asia/Kolkata">Asia/Kolkata</option>
            <option value="UTC">UTC</option>
            <option value="America/New_York">America/New_York</option>
            <option value="Europe/London">Europe/London</option>
          </select>
          <div className="flex rounded-xl bg-[var(--bg-subtle)] p-1 text-xs">
            {(["daily", "weekly", "monthly"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`rounded-lg px-3 py-1.5 capitalize ${
                  view === v ? "bg-[var(--bg-surface)] font-semibold shadow-sm" : "text-[var(--text-secondary)]"
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={runDueJobs}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)]"
          >
            <Play className="h-3.5 w-3.5" /> Run Due Queue
          </button>
        </div>
      </div>

      {msg && (
        <div role="status" aria-live="polite" className="rounded-xl bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-600 dark:text-emerald-400">
          {msg}
        </div>
      )}

      <div className="flex gap-2 border-b border-[var(--border-subtle)] pb-2">
        {(
          [
            ["scheduled", `Scheduled & Failed (${filteredScheduled.length})`],
            ["published", `Published (${published.length})`],
            ["drafts", `Drafts (${drafts.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
              tab === key
                ? "bg-[#0a66c2] text-white"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
          Loading calendar...
        </div>
      ) : tab === "scheduled" ? (
        filteredScheduled.length === 0 ? (
          <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
            No scheduled posts in this {view} window.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredScheduled.map((item) => (
              <div key={item.id} className="surface-card p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Calendar className="h-4 w-4 text-[#0a66c2]" />
                      <span className="text-sm font-semibold">{item.topic}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${
                          item.status === "failed"
                            ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                            : item.status === "awaiting_approval"
                            ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                            : "bg-[#0a66c2]/12 text-[#0a66c2] dark:text-sky-400"
                        }`}
                      >
                        {item.status.replace("_", " ")}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-[var(--text-secondary)]">
                      {formatZonedDateTime(item.scheduled_for_utc, timezone)} ({timezone})
                      {item.retry_count > 0 && ` · Retries: ${item.retry_count}`}
                    </div>
                    {item.last_error && (
                      <div className="mt-1.5 text-xs text-rose-500">Last error: {item.last_error}</div>
                    )}
                    <p className="mt-2 whitespace-pre-wrap text-xs text-[var(--text-secondary)]">
                      {item.content}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    {!item.is_approved && (
                      <button
                        type="button"
                        onClick={() => approveScheduled(item.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <Check className="h-3.5 w-3.5" /> Approve
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(item);
                        setNewContent(item.content);
                        setNewDt(new Date(item.scheduled_for_utc).toISOString().slice(0, 16));
                      }}
                      className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
                    >
                      Reschedule
                    </button>
                    <button
                      type="button"
                      onClick={() => retryPost(item.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Publish Now
                    </button>
                    <button
                      type="button"
                      onClick={() => cancelPost(item.id)}
                      aria-label="Cancel scheduled post"
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : tab === "published" ? (
        <div className="space-y-3">
          {published.map((p) => (
            <div key={p.id} className="surface-card p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{p.topic}</span>
                    {p.is_simulated ? (
                      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        SIMULATED (Demo)
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        Confirmed LinkedIn Post
                      </span>
                    )}
                    <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                      Metrics: {p.metrics_source}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-secondary)]">
                    Published {formatZonedDateTime(p.published_at, timezone)} · ID: {p.linkedin_post_id}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-xs text-[var(--text-secondary)]">
                    {p.content}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-4 text-xs font-medium">
                    <span>Impressions: {p.impressions.toLocaleString()}</span>
                    <span>Reactions: {p.reactions}</span>
                    <span>Comments: {p.comments_count}</span>
                    <span>Reposts: {p.reposts}</span>
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMetricPost(p);
                      setImp(p.impressions);
                      setRx(p.reactions);
                      setCm(p.comments_count);
                      setRp(p.reposts);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
                  >
                    <BarChart2 className="h-3.5 w-3.5" /> Update Actual Metrics
                  </button>
                  {p.linkedin_post_url && (
                    <a
                      href={p.linkedin_post_url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg bg-[#0a66c2] px-3 py-1.5 text-xs font-medium text-white"
                    >
                      View Post
                    </a>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {drafts.length === 0 ? (
            <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
              No saved drafts yet.
            </div>
          ) : (
            drafts.map((d) => (
              <div key={d.id} className="surface-card p-4">
                <div className="text-sm font-semibold">{d.topic}</div>
                <div className="mt-1 text-xs text-[var(--text-secondary)]">
                  Updated {formatZonedDateTime(d.updated_at, timezone)}
                </div>
                <p className="mt-2 whitespace-pre-wrap text-xs text-[var(--text-secondary)]">
                  {d.full_content}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      <ModalDialog open={Boolean(editing)} onClose={() => setEditing(null)} title="Reschedule & Edit Post">
        <form onSubmit={saveReschedule} className="space-y-4">
          <div>
            <label htmlFor="resched-dt" className="mb-1 block text-xs font-medium">
              New Date & Time ({timezone})
            </label>
            <input
              id="resched-dt"
              type="datetime-local"
              required
              value={newDt}
              onChange={(e) => setNewDt(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="resched-body" className="mb-1 block text-xs font-medium">
              Post Content
            </label>
            <textarea
              id="resched-body"
              rows={7}
              required
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent p-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#0a66c2] px-4 py-2 text-xs font-semibold text-white"
            >
              Save Schedule
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(metricPost)}
        onClose={() => setMetricPost(null)}
        title="Enter Actual Post Metrics"
      >
        <form onSubmit={saveMetrics} className="space-y-3">
          <p className="text-xs text-[var(--text-secondary)]">
            LinkedIn restricts automated personal analytics for self-serve apps. Enter verified counts from your LinkedIn post analytics view.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="m-imp" className="mb-1 block text-xs font-medium">Impressions</label>
              <input id="m-imp" type="number" min={0} value={imp} onChange={(e) => setImp(Number(e.target.value))} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="m-rx" className="mb-1 block text-xs font-medium">Reactions</label>
              <input id="m-rx" type="number" min={0} value={rx} onChange={(e) => setRx(Number(e.target.value))} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="m-cm" className="mb-1 block text-xs font-medium">Comments</label>
              <input id="m-cm" type="number" min={0} value={cm} onChange={(e) => setCm(Number(e.target.value))} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="m-rp" className="mb-1 block text-xs font-medium">Reposts</label>
              <input id="m-rp" type="number" min={0} value={rp} onChange={(e) => setRp(Number(e.target.value))} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMetricPost(null)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs">
              Cancel
            </button>
            <button type="submit" className="rounded-xl bg-[#0a66c2] px-4 py-2 text-xs font-semibold text-white">
              Save Actual Metrics
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
