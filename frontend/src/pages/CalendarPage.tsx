import React, { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { ModalDialog } from "../components/ModalDialog";
import { Button, EmptyState, Notice, PageHeader, SegmentedControl, buttonClass } from "../components/ui";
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

/** Calendar date (YYYY-MM-DD) of an instant in the given timezone. */
function dayKey(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function pillClass(status: string): string {
  if (status === "failed") return "bg-rose-500/15 text-rose-700 dark:text-rose-400";
  if (status === "awaiting_approval") return "bg-amber-500/15 text-amber-700 dark:text-amber-400";
  return "bg-accent/12 text-link";
}

interface CalendarGridProps {
  items: ScheduledItem[];
  timezone: string;
  horizonDays: number;
  onSelect: (item: ScheduledItem) => void;
}

/** Full weeks (Monday first) from the current week through the end of the visible window. */
function CalendarGrid({ items, timezone, horizonDays, onSelect }: CalendarGridProps) {
  const todayKey = dayKey(new Date(), timezone);
  // Day arithmetic runs on UTC midnights so daylight saving never skips or repeats a date.
  const today = new Date(`${todayKey}T00:00:00Z`);
  const daysSinceMonday = (today.getUTCDay() + 6) % 7;
  const weeks = Math.ceil((daysSinceMonday + horizonDays + 1) / 7);
  const days = Array.from({ length: weeks * 7 }, (_, i) => {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - daysSinceMonday + i);
    return d;
  });

  const itemsByDay = new Map<string, ScheduledItem[]>();
  for (const item of items) {
    const key = dayKey(new Date(item.scheduled_for_utc), timezone);
    itemsByDay.set(key, [...(itemsByDay.get(key) ?? []), item]);
  }

  return (
    <div className="surface-card overflow-hidden">
      <div className="grid grid-cols-7 text-center text-xs text-[var(--text-secondary)]">
        {days.slice(0, 7).map((d) => (
          <div key={d.getUTCDay()} className="py-2.5">
            {d.toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" })}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d, i) => {
          const key = d.toISOString().slice(0, 10);
          const isToday = key === todayKey;
          const showMonth = i === 0 || d.getUTCDate() === 1;
          return (
            <div
              key={key}
              className={`min-h-20 min-w-0 border-t border-[var(--border-subtle)] p-1 sm:min-h-28 sm:p-2 ${
                i % 7 === 0 ? "" : "border-l"
              }`}
            >
              <div className="flex items-center justify-center gap-1 text-xs sm:justify-start">
                {showMonth && (
                  <span className="hidden text-[var(--text-secondary)] sm:inline">
                    {d.toLocaleDateString(undefined, { month: "short", timeZone: "UTC" })}
                  </span>
                )}
                <span
                  aria-current={isToday ? "date" : undefined}
                  className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full tabular-nums ${
                    isToday ? "bg-accent font-semibold text-white" : key < todayKey ? "text-[var(--text-secondary)]" : ""
                  }`}
                >
                  {d.getUTCDate()}
                </span>
              </div>
              <div className="mt-1 space-y-1">
                {(itemsByDay.get(key) ?? []).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelect(item)}
                    title={item.topic}
                    aria-label={`Reschedule ${item.topic}`}
                    className={`block h-2.5 w-full cursor-pointer truncate rounded-full text-left text-[12px] sm:h-auto sm:px-2 sm:py-0.5 ${pillClass(item.status)}`}
                  >
                    <span className="hidden sm:inline">{item.topic}</span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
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

  function openReschedule(item: ScheduledItem) {
    setEditing(item);
    setNewContent(item.content);
    setNewDt(new Date(item.scheduled_for_utc).toISOString().slice(0, 16));
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Calendar">
        <select
          aria-label="Calendar timezone"
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          className={buttonClass("secondary")}
        >
          <option value="Asia/Kolkata">Asia/Kolkata</option>
          <option value="UTC">UTC</option>
          <option value="America/New_York">America/New_York</option>
          <option value="Europe/London">Europe/London</option>
        </select>
        <Button onClick={runDueJobs}>Run Due Queue</Button>
      </PageHeader>

      {msg && <Notice kind="ok">{msg}</Notice>}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedControl
          label="Post status"
          className="sm:w-96"
          value={tab}
          onChange={setTab}
          options={[
            { value: "scheduled", label: `Scheduled (${filteredScheduled.length})` },
            { value: "published", label: `Published (${published.length})` },
            { value: "drafts", label: `Drafts (${drafts.length})` },
          ]}
        />
        {tab === "scheduled" && (
          <SegmentedControl
            label="Calendar range"
            className="sm:w-60"
            value={view}
            onChange={setView}
            options={[
              { value: "daily", label: "Day" },
              { value: "weekly", label: "Week" },
              { value: "monthly", label: "Month" },
            ]}
          />
        )}
      </div>

      {loading ? (
        <EmptyState>Loading calendar...</EmptyState>
      ) : tab === "scheduled" ? (
        <>
          {view !== "daily" && (
            <CalendarGrid
              items={filteredScheduled}
              timezone={timezone}
              horizonDays={horizonDays}
              onSelect={openReschedule}
            />
          )}
          {filteredScheduled.length === 0 ? (
            <EmptyState>Nothing scheduled in this {view} window.</EmptyState>
          ) : (
            <ul className="surface-card divide-y divide-[var(--border-subtle)] px-6">
              {filteredScheduled.map((item) => (
                <li key={item.id} className="flex flex-col gap-4 py-5 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{item.topic}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-[12px] capitalize ${pillClass(item.status)}`}>
                        {item.status.replace("_", " ")}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs tabular-nums text-[var(--text-secondary)]">
                      {formatZonedDateTime(item.scheduled_for_utc, timezone)} ({timezone})
                      {item.retry_count > 0 && ` · Retries: ${item.retry_count}`}
                    </div>
                    {item.last_error && (
                      <div className="mt-1.5 text-xs text-rose-700 dark:text-rose-400">Last error: {item.last_error}</div>
                    )}
                    <p className="mt-2 whitespace-pre-wrap text-xs text-[var(--text-secondary)]">{item.content}</p>
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    {!item.is_approved && (
                      <Button variant="primary" size="sm" onClick={() => approveScheduled(item.id)}>
                        Approve
                      </Button>
                    )}
                    <Button size="sm" onClick={() => openReschedule(item)}>
                      Reschedule
                    </Button>
                    <Button size="sm" onClick={() => retryPost(item.id)}>
                      Publish Now
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => cancelPost(item.id)}
                      aria-label="Cancel scheduled post"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : tab === "published" ? (
        published.length === 0 ? (
          <EmptyState>No published posts yet.</EmptyState>
        ) : (
          <ul className="surface-card divide-y divide-[var(--border-subtle)] px-6">
            {published.map((p) => (
              <li key={p.id} className="flex flex-col gap-4 py-5 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{p.topic}</span>
                    {p.is_simulated ? (
                      <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[12px] text-amber-700 dark:text-amber-400">
                        Simulated (demo)
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[12px] text-emerald-700 dark:text-emerald-400">
                        Confirmed on LinkedIn
                      </span>
                    )}
                    <span className="text-xs text-[var(--text-secondary)]">Metrics: {p.metrics_source}</span>
                  </div>
                  <div className="mt-0.5 break-words text-xs text-[var(--text-secondary)]">
                    Published {formatZonedDateTime(p.published_at, timezone)} · ID: {p.linkedin_post_id}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-xs text-[var(--text-secondary)]">{p.content}</p>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
                    <span>{p.impressions.toLocaleString()} impressions</span>
                    <span>{p.reactions} reactions</span>
                    <span>{p.comments_count} comments</span>
                    <span>{p.reposts} reposts</span>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      setMetricPost(p);
                      setImp(p.impressions);
                      setRx(p.reactions);
                      setCm(p.comments_count);
                      setRp(p.reposts);
                    }}
                  >
                    Update Metrics
                  </Button>
                  {p.linkedin_post_url && (
                    <a
                      href={p.linkedin_post_url}
                      target="_blank"
                      rel="noreferrer"
                      className={buttonClass("secondary", "sm")}
                    >
                      View Post
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )
      ) : drafts.length === 0 ? (
        <EmptyState>No saved drafts yet.</EmptyState>
      ) : (
        <ul className="surface-card divide-y divide-[var(--border-subtle)] px-6">
          {drafts.map((d) => (
            <li key={d.id} className="py-5">
              <div className="text-sm font-semibold">{d.topic}</div>
              <div className="mt-0.5 text-xs tabular-nums text-[var(--text-secondary)]">
                Updated {formatZonedDateTime(d.updated_at, timezone)}
              </div>
              <p className="mt-2 whitespace-pre-wrap text-xs text-[var(--text-secondary)]">{d.full_content}</p>
            </li>
          ))}
        </ul>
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
              className="field"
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
              className="field"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              onClick={() => setEditing(null)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
            >
              Save Schedule
            </Button>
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
              <input id="m-imp" type="number" min={0} value={imp} onChange={(e) => setImp(Number(e.target.value))} className="field" />
            </div>
            <div>
              <label htmlFor="m-rx" className="mb-1 block text-xs font-medium">Reactions</label>
              <input id="m-rx" type="number" min={0} value={rx} onChange={(e) => setRx(Number(e.target.value))} className="field" />
            </div>
            <div>
              <label htmlFor="m-cm" className="mb-1 block text-xs font-medium">Comments</label>
              <input id="m-cm" type="number" min={0} value={cm} onChange={(e) => setCm(Number(e.target.value))} className="field" />
            </div>
            <div>
              <label htmlFor="m-rp" className="mb-1 block text-xs font-medium">Reposts</label>
              <input id="m-rp" type="number" min={0} value={rp} onChange={(e) => setRp(Number(e.target.value))} className="field" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setMetricPost(null)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit">
              Save Actual Metrics
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
