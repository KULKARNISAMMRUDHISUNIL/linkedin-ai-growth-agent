import React, { useEffect, useState } from "react";
import { ChevronLeft, ExternalLink, Plus, ShieldAlert } from "lucide-react";
import { ModalDialog } from "../components/ModalDialog";
import { Button, EmptyState, Notice, PageHeader, SegmentedControl, buttonClass } from "../components/ui";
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
  const [selectedId, setSelectedId] = useState<number | null>(null);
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

  // Desktop always shows an item; on mobile the detail pane opens only once one is picked.
  const pickedItem = visibleItems.find((i) => i.id === selectedId);
  const selected = pickedItem ?? visibleItems[0];
  const currentComment = selected
    ? draftComments[selected.id] ?? selected.edited_comment ?? selected.ai_comment
    : "";
  const isEditing = selected !== undefined && editingId === selected.id;

  return (
    <div className="space-y-6">
      <PageHeader title="Engagement" subtitle="Review replies drafted in your voice before they go out.">
        <Button variant="primary" onClick={() => setAddModalOpen(true)}>
          <Plus className="h-4 w-4" /> Draft a Reply
        </Button>
      </PageHeader>

      {statusMsg && <Notice kind="ok">{statusMsg}</Notice>}
      {errorMsg && <Notice kind="error">{errorMsg}</Notice>}

      <div className="overflow-x-auto">
        <SegmentedControl
          label="Filter inbox"
          className="min-w-[34rem] max-w-2xl"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All" },
            { value: "mention", label: "Mentions" },
            { value: "frequent_connection", label: "Connections" },
            { value: "industry", label: "Industry" },
            { value: "history", label: `History (${history.length})` },
          ]}
        />
      </div>

      {filter === "history" ? (
        history.length === 0 ? (
          <EmptyState>No replies sent yet.</EmptyState>
        ) : (
          <ul className="surface-card divide-y divide-[var(--border-subtle)] px-6">
            {history.map((h) => (
              <li key={h.id} className="py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-xs text-[var(--text-secondary)]">
                  <span>
                    <span className="text-sm font-medium text-[var(--text-primary)]">{h.person_name}</span> ·{" "}
                    <span className="capitalize">{h.category.replace("_", " ")}</span>
                  </span>
                  <span>
                    {h.execution_mode} · {formatZonedDateTime(h.executed_at, defaultTimezone)}
                  </span>
                </div>
                <p className="mt-1.5 text-sm">{h.comment_text}</p>
              </li>
            ))}
          </ul>
        )
      ) : !selected ? (
        <EmptyState>You're all caught up here.</EmptyState>
      ) : (
        <div className="surface-card overflow-hidden lg:grid lg:h-[calc(100vh-17rem)] lg:min-h-[32rem] lg:grid-cols-[20rem_minmax(0,1fr)]">
          <ul
            aria-label="Conversations"
            className={`space-y-0.5 overflow-y-auto border-[var(--border-subtle)] p-2 lg:block lg:border-r ${
              pickedItem ? "hidden" : ""
            }`}
          >
            {visibleItems.map((item) => {
              const isSelected = item.id === selected.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full cursor-pointer rounded-xl px-3.5 py-3 text-left transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.06] ${
                      isSelected ? "lg:bg-black/[0.06] lg:dark:bg-white/10" : ""
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">{item.person_name}</span>
                      {item.risk_level === "high" && (
                        <ShieldAlert
                          aria-label="Sensitive topic"
                          className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
                        />
                      )}
                    </span>
                    <span className="block text-xs text-[var(--text-secondary)]">{badgeForCategory(item.category)}</span>
                    <span className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">
                      {item.original_post_content}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <article className={`space-y-6 overflow-y-auto p-6 lg:block ${pickedItem ? "" : "hidden"}`}>
            <Button variant="ghost" size="sm" className="-ml-3 lg:hidden" onClick={() => setSelectedId(null)}>
              <ChevronLeft className="h-4 w-4" /> Inbox
            </Button>

            <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h2 className="text-[22px] font-semibold tracking-tight">{selected.person_name}</h2>
                <div className="text-xs text-[var(--text-secondary)]">{selected.person_headline}</div>
              </div>
              {selected.original_post_url && (
                <a
                  href={selected.original_post_url}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonClass("secondary", "sm", "self-start")}
                >
                  Original post <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </header>

            {selected.risk_level === "high" && (
              <div className="flex items-center gap-2 rounded-xl bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-400">
                <ShieldAlert className="h-4 w-4 shrink-0" /> Sensitive topic. Review this one yourself before replying.
              </div>
            )}

            <div>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{selected.original_post_content}</p>
              <p className="mt-3 text-xs text-[var(--text-secondary)]">Why this post: {selected.selection_reason}</p>
            </div>

            <div className="subtle-panel p-4">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Your reply, drafted by AI</span>
                <button
                  type="button"
                  onClick={() => handleCopy(currentComment)}
                  className="cursor-pointer text-link hover:underline"
                >
                  Copy
                </button>
              </div>
              {isEditing ? (
                <textarea
                  aria-label="Edit reply"
                  rows={4}
                  autoFocus
                  value={currentComment}
                  onChange={(e) => setDraftComments((prev) => ({ ...prev, [selected.id]: e.target.value }))}
                  className="field mt-2 bg-[var(--bg-surface)]"
                />
              ) : (
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{currentComment}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selected.status === "manual_ready" ? (
                <Button variant="primary" onClick={() => handleApprove(selected, true)}>
                  Mark Posted on LinkedIn
                </Button>
              ) : (
                <Button variant="primary" onClick={() => handleApprove(selected, false)}>
                  Approve
                </Button>
              )}
              <Button onClick={() => setEditingId(isEditing ? null : selected.id)}>
                {isEditing ? "Done Editing" : "Edit"}
              </Button>
              <Button variant="ghost" onClick={() => handleIgnore(selected.id)}>
                Ignore
              </Button>
            </div>
          </article>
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
              className="field"
            >
              <option value="mention">Post Mentioning You</option>
              <option value="frequent_connection">Frequent Connection</option>
              <option value="industry">Industry Discussion</option>
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="opp-person" className="mb-1 block text-xs font-medium">Author Name</label>
              <input id="opp-person" required value={newPerson} onChange={(e) => setNewPerson(e.target.value)} className="field" />
            </div>
            <div>
              <label htmlFor="opp-headline" className="mb-1 block text-xs font-medium">Headline</label>
              <input id="opp-headline" value={newHeadline} onChange={(e) => setNewHeadline(e.target.value)} className="field" />
            </div>
          </div>
          <div>
            <label htmlFor="opp-url" className="mb-1 block text-xs font-medium">Post URL (optional)</label>
            <input id="opp-url" type="url" value={newPostUrl} onChange={(e) => setNewPostUrl(e.target.value)} placeholder="https://www.linkedin.com/feed/update/..." className="field" />
          </div>
          <div>
            <label htmlFor="opp-content" className="mb-1 block text-xs font-medium">Post Content</label>
            <textarea id="opp-content" rows={4} required value={newPostContent} onChange={(e) => setNewPostContent(e.target.value)} className="field" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setAddModalOpen(false)}>Cancel</Button>
            <Button variant="primary" type="submit">Generate Reply</Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
