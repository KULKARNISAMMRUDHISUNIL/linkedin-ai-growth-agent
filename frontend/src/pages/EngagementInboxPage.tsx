import React, { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Plus,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { ModalDialog } from "../components/ModalDialog";
import { api, formatZonedDateTime } from "../lib/api";

interface QueueItem {
  id: number;
  category: "mention" | "frequent_connection" | "industry";
  person_name: string;
  person_headline: string;
  person_profile_url: string;
  original_post_content: string;
  original_post_url: string;
  selection_reason: string;
  ai_comment: string;
  edited_comment: string | null;
  risk_level: "low" | "medium" | "high";
  sensitivity_flags: string[];
  can_auto_publish: boolean;
  status: string;
  created_at: string;
}

interface HistoryItem {
  id: number;
  category: string;
  person_name: string;
  original_post_url: string;
  comment_text: string;
  execution_mode: string;
  executed_at: string;
}

export function EngagementInboxPage({ defaultTimezone }: { defaultTimezone: string }) {
  const [filter, setFilter] = useState<"all" | "mention" | "frequent_connection" | "industry" | "history">("all");
  const [items, setItems] = useState<QueueItem[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftComments, setDraftComments] = useState<Record<number, string>>({});
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [addModalOpen, setAddModalOpen] = useState(false);

  // New opportunity form
  const [newCat, setNewCat] = useState<"mention" | "frequent_connection" | "industry">("industry");
  const [newPerson, setNewPerson] = useState("");
  const [newHeadline, setNewHeadline] = useState("");
  const [newPostContent, setNewPostContent] = useState("");
  const [newPostUrl, setNewPostUrl] = useState("");

  async function load() {
    const res = await api.get<{ items: QueueItem[]; history: HistoryItem[] }>("/engagement/queue");
    setItems(res.items);
    setHistory(res.history);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleApprove(item: QueueItem, markManuallyPosted = false) {
    setErrorMsg("");
    setStatusMsg("");
    try {
      const text = draftComments[item.id] ?? item.edited_comment ?? item.ai_comment;
      const res = await api.post<{ message: string; execution_mode: string }>(
        `/engagement/${item.id}/approve`,
        { edited_comment: text, mark_manually_posted: markManuallyPosted }
      );
      setStatusMsg(res.message);
      setEditingId(null);
      load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not approve engagement.");
    }
  }

  async function handleIgnore(id: number) {
    await api.post(`/engagement/${id}/ignore`);
    load();
  }

  async function handleCopy(text: string) {
    await navigator.clipboard.writeText(text);
    setStatusMsg("Prepared comment copied to clipboard.");
  }

  async function handleAddOpportunity(e: React.FormEvent) {
    e.preventDefault();
    await api.post("/engagement/queue", {
      category: newCat,
      person_name: newPerson,
      person_headline: newHeadline,
      original_post_content: newPostContent,
      original_post_url: newPostUrl,
      selection_reason: "Submitted to Engagement Agent for personalized comment drafting.",
    });
    setAddModalOpen(false);
    setNewPerson("");
    setNewHeadline("");
    setNewPostContent("");
    setNewPostUrl("");
    setStatusMsg("Personalized reply generated and added to inbox.");
    load();
  }

  const visibleItems = items.filter((i) => {
    if (i.status === "ignored" || i.status === "published") return false;
    if (filter === "all") return true;
    return i.category === filter;
  });

  const badgeForCategory = (cat: QueueItem["category"]) => {
    if (cat === "mention") return "Mentioned You";
    if (cat === "frequent_connection") return "Frequent Connection";
    return "Industry Conversation";
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Engagement Inbox</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Review personalized replies for mentions, frequent connections, and industry posts. Never copies or repeats generic praise.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0a66c2] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#004182]"
        >
          <Plus className="h-4 w-4" /> Analyze Post & Draft Reply
        </button>
      </div>

      {statusMsg && (
        <div role="status" aria-live="polite" className="rounded-xl bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-600 dark:text-emerald-400">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-xl bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400">
          {errorMsg}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", "All Active"],
            ["mention", "Mentions"],
            ["frequent_connection", "Frequent Connections"],
            ["industry", "Industry Posts"],
            ["history", `History (${history.length})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
              filter === k
                ? "bg-[#0a66c2] text-white"
                : "border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filter === "history" ? (
        <div className="space-y-3">
          {history.map((h) => (
            <div key={h.id} className="surface-card p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">
                  {h.person_name} · <span className="capitalize">{h.category.replace("_", " ")}</span>
                </span>
                <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px]">
                  {h.execution_mode} · {formatZonedDateTime(h.executed_at, defaultTimezone)}
                </span>
              </div>
              <p className="mt-2 text-sm">{h.comment_text}</p>
            </div>
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
          No pending engagement items in this category.
        </div>
      ) : (
        <div className="space-y-4">
          {visibleItems.map((item) => {
            const currentComment = draftComments[item.id] ?? item.edited_comment ?? item.ai_comment;
            const isEditing = editingId === item.id;
            return (
              <article key={item.id} className="surface-card space-y-3 p-5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold">{item.person_name}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          item.category === "mention"
                            ? "bg-purple-500/15 text-purple-600 dark:text-purple-400"
                            : item.category === "frequent_connection"
                            ? "bg-sky-500/15 text-sky-600 dark:text-sky-400"
                            : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {badgeForCategory(item.category)}
                      </span>
                      {item.risk_level === "high" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                          <ShieldAlert className="h-3 w-3" /> Sensitive Topic — Manual Review Required
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)]">{item.person_headline}</div>
                    <div className="mt-1 text-xs font-medium text-[#0a66c2] dark:text-sky-400">
                      Why selected: {item.selection_reason}
                    </div>
                  </div>
                  {item.original_post_url && (
                    <a
                      href={item.original_post_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
                    >
                      Original Post <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>

                <blockquote className="subtle-panel border-l-4 border-l-[#0a66c2] p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {item.original_post_content}
                </blockquote>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>AI-Generated Reply (in your voice)</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(currentComment)}
                      className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </button>
                  </div>
                  {isEditing ? (
                    <textarea
                      rows={3}
                      value={currentComment}
                      onChange={(e) =>
                        setDraftComments((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent p-3 text-sm"
                    />
                  ) : (
                    <p className="rounded-xl border border-[var(--border-subtle)] p-3 text-sm">
                      {currentComment}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditingId(isEditing ? null : item.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> {isEditing ? "Done Editing" : "Edit"}
                  </button>
                  {item.status === "manual_ready" ? (
                    <button
                      type="button"
                      onClick={() => handleApprove(item, true)}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" /> Mark Posted on LinkedIn
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleApprove(item, false)}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#0a66c2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#004182]"
                    >
                      <Check className="h-3.5 w-3.5" /> Approve
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleIgnore(item.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Ignore
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ModalDialog
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Analyze LinkedIn Post & Draft Reply"
      >
        <form onSubmit={handleAddOpportunity} className="space-y-3">
          <div>
            <label htmlFor="opp-cat" className="mb-1 block text-xs font-medium">Category</label>
            <select
              id="opp-cat"
              value={newCat}
              onChange={(e) => setNewCat(e.target.value as typeof newCat)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            >
              <option value="mention">Post Mentioning You</option>
              <option value="frequent_connection">Frequent Connection</option>
              <option value="industry">Industry Discussion</option>
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="opp-person" className="mb-1 block text-xs font-medium">Author Name</label>
              <input id="opp-person" required value={newPerson} onChange={(e) => setNewPerson(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="opp-headline" className="mb-1 block text-xs font-medium">Headline</label>
              <input id="opp-headline" value={newHeadline} onChange={(e) => setNewHeadline(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label htmlFor="opp-url" className="mb-1 block text-xs font-medium">Post URL (optional)</label>
            <input id="opp-url" type="url" value={newPostUrl} onChange={(e) => setNewPostUrl(e.target.value)} placeholder="https://www.linkedin.com/feed/update/..." className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="opp-content" className="mb-1 block text-xs font-medium">Post Content</label>
            <textarea id="opp-content" rows={4} required value={newPostContent} onChange={(e) => setNewPostContent(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent p-3 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddModalOpen(false)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs">Cancel</button>
            <button type="submit" className="rounded-xl bg-[#0a66c2] px-4 py-2 text-xs font-semibold text-white">Generate Reply</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
