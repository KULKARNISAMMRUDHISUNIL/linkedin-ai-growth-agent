import React, { useEffect, useState } from "react";
import { BookMarked, Edit3, Plus, Trash2 } from "lucide-react";
import { ModalDialog } from "../components/ModalDialog";
import { api } from "../lib/api";

interface KBEntry {
  id: number;
  entry_type: string;
  title: string;
  organization: string;
  date_range: string;
  description: string;
  outcomes: string;
  tags: string[];
}

const ENTRY_TYPES = [
  "project",
  "internship",
  "certification",
  "competition",
  "skill",
  "achievement",
  "event",
  "leadership",
  "milestone",
  "goal",
];

export function KnowledgeBasePage() {
  const [entries, setEntries] = useState<KBEntry[]>([]);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [entryType, setEntryType] = useState("project");
  const [title, setTitle] = useState("");
  const [organization, setOrganization] = useState("");
  const [dateRange, setDateRange] = useState("");
  const [description, setDescription] = useState("");
  const [outcomes, setOutcomes] = useState("");
  const [tags, setTags] = useState("");

  async function load() {
    setEntries(await api.get<KBEntry[]>("/kb"));
  }

  useEffect(() => {
    load();
  }, []);

  function openNew() {
    setEditingId(null);
    setEntryType("project");
    setTitle("");
    setOrganization("");
    setDateRange("");
    setDescription("");
    setOutcomes("");
    setTags("");
    setOpen(true);
  }

  function openEdit(k: KBEntry) {
    setEditingId(k.id);
    setEntryType(k.entry_type);
    setTitle(k.title);
    setOrganization(k.organization);
    setDateRange(k.date_range);
    setDescription(k.description);
    setOutcomes(k.outcomes);
    setTags((k.tags || []).join(", "));
    setOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const body = {
      entry_type: entryType,
      title,
      organization,
      date_range: dateRange,
      description,
      outcomes,
      tags: tags.split(",").map((s) => s.trim()).filter(Boolean),
    };
    if (editingId) {
      await api.patch(`/kb/${editingId}`, body);
    } else {
      await api.post("/kb", body);
    }
    setOpen(false);
    load();
  }

  async function handleDelete(id: number) {
    await api.del(`/kb/${id}`);
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Personal Knowledge Base</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Verified ground truth of your projects, internships, awards, and milestones. The AI relies on this instead of fabricating details.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0a66c2] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#004182]"
        >
          <Plus className="h-4 w-4" /> Add Milestone / Project
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {entries.map((k) => (
          <article key={k.id} className="surface-card flex flex-col justify-between p-5">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#0a66c2]/12 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[#0a66c2] dark:text-sky-400">
                    <BookMarked className="h-3 w-3" /> {k.entry_type}
                  </span>
                  <h2 className="mt-2 text-base font-bold">{k.title}</h2>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {k.organization} {k.date_range ? `· ${k.date_range}` : ""}
                  </div>
                </div>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(k)}
                    aria-label={`Edit ${k.title}`}
                    className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(k.id)}
                    aria-label={`Delete ${k.title}`}
                    className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">{k.description}</p>
              {k.outcomes && (
                <p className="mt-2 text-xs font-medium">Outcome: {k.outcomes}</p>
              )}
            </div>

            {k.tags?.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)] pt-3">
                {k.tags.map((t) => (
                  <span key={t} className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px]">
                    {t}
                  </span>
                ))}
              </div>
            )}
          </article>
        ))}
      </div>

      <ModalDialog open={open} onClose={() => setOpen(false)} title={editingId ? "Edit Knowledge Entry" : "Add Knowledge Entry"}>
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="kb-type" className="mb-1 block text-xs font-medium">Category</label>
              <select id="kb-type" value={entryType} onChange={(e) => setEntryType(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm capitalize">
                {ENTRY_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="kb-date" className="mb-1 block text-xs font-medium">Date / Range</label>
              <input id="kb-date" value={dateRange} onChange={(e) => setDateRange(e.target.value)} placeholder="e.g., Oct 2026" className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label htmlFor="kb-title" className="mb-1 block text-xs font-medium">Title</label>
            <input id="kb-title" required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="kb-org" className="mb-1 block text-xs font-medium">Organization / Event</label>
            <input id="kb-org" value={organization} onChange={(e) => setOrganization(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="kb-desc" className="mb-1 block text-xs font-medium">Verified Description</label>
            <textarea id="kb-desc" rows={3} required value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent p-2.5 text-sm" />
          </div>
          <div>
            <label htmlFor="kb-out" className="mb-1 block text-xs font-medium">Measured Outcomes / Learnings</label>
            <input id="kb-out" value={outcomes} onChange={(e) => setOutcomes(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="kb-tags" className="mb-1 block text-xs font-medium">Tags (comma-separated)</label>
            <input id="kb-tags" value={tags} onChange={(e) => setTags(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs">Cancel</button>
            <button type="submit" className="rounded-xl bg-[#0a66c2] px-4 py-2 text-xs font-semibold text-white">Save Entry</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
