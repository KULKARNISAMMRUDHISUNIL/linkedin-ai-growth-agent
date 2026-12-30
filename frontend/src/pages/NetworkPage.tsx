import React, { useEffect, useState } from "react";
import { ExternalLink, Plus, Trash2, Users } from "lucide-react";
import { ModalDialog } from "../components/ModalDialog";
import { api } from "../lib/api";

interface NetworkPerson {
  id: number;
  person_name: string;
  profile_url: string;
  headline: string;
  company: string;
  relationship_strength: number;
  interactions_count: number;
  mutual_engagements: number;
  content_categories: string[];
  recent_post_summary: string;
  recent_post_url: string;
  notes: string;
}

export function NetworkPage() {
  const [people, setPeople] = useState<NetworkPerson[]>([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [headline, setHeadline] = useState("");
  const [company, setCompany] = useState("");
  const [profileUrl, setProfileUrl] = useState("");
  const [categories, setCategories] = useState("Artificial Intelligence, Software Development");
  const [notes, setNotes] = useState("");

  async function load() {
    setPeople(await api.get<NetworkPerson[]>("/network"));
  }

  useEffect(() => {
    load();
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    await api.post("/network", {
      person_name: name,
      headline,
      company,
      profile_url: profileUrl,
      content_categories: categories.split(",").map((s) => s.trim()).filter(Boolean),
      notes,
      relationship_strength: 75,
    });
    setOpen(false);
    setName("");
    setHeadline("");
    setCompany("");
    setProfileUrl("");
    setNotes("");
    load();
  }

  async function handleDelete(id: number) {
    await api.del(`/network/${id}`);
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Network Intelligence</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Tracks people you regularly engage with, their topics, and high-value collaboration opportunities.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0a66c2] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#004182]"
        >
          <Plus className="h-4 w-4" /> Add Connection
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {people.map((p) => (
          <article key={p.id} className="surface-card flex flex-col justify-between p-5">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0a66c2]/15 text-sm font-bold text-[#0a66c2] dark:text-sky-400">
                    <Users className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold">{p.person_name}</h2>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {p.headline} {p.company ? `· ${p.company}` : ""}
                    </div>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {Math.round(p.relationship_strength)}% match
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {p.content_categories.map((cat) => (
                  <span
                    key={cat}
                    className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium"
                  >
                    {cat}
                  </span>
                ))}
              </div>

              {p.recent_post_summary && (
                <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                  <span className="font-semibold text-[var(--text-primary)]">Recent topic: </span>
                  {p.recent_post_summary}
                </p>
              )}
              {p.notes && (
                <p className="mt-1.5 text-xs italic text-[var(--text-secondary)]">{p.notes}</p>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs">
              <span className="text-[var(--text-secondary)]">
                {p.interactions_count} interactions · {p.mutual_engagements} mutual
              </span>
              <div className="flex items-center gap-2">
                {p.profile_url && (
                  <a
                    href={p.profile_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#0a66c2] hover:underline"
                  >
                    Profile <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(p.id)}
                  aria-label={`Remove ${p.person_name}`}
                  className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      <ModalDialog open={open} onClose={() => setOpen(false)} title="Add Frequent Connection">
        <form onSubmit={handleAdd} className="space-y-3">
          <div>
            <label htmlFor="net-name" className="mb-1 block text-xs font-medium">Name</label>
            <input id="net-name" required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="net-hl" className="mb-1 block text-xs font-medium">Headline</label>
              <input id="net-hl" value={headline} onChange={(e) => setHeadline(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="net-co" className="mb-1 block text-xs font-medium">Company</label>
              <input id="net-co" value={company} onChange={(e) => setCompany(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label htmlFor="net-url" className="mb-1 block text-xs font-medium">LinkedIn Profile URL</label>
            <input id="net-url" type="url" value={profileUrl} onChange={(e) => setProfileUrl(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="net-cats" className="mb-1 block text-xs font-medium">Topics (comma-separated)</label>
            <input id="net-cats" value={categories} onChange={(e) => setCategories(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="net-notes" className="mb-1 block text-xs font-medium">Relationship Notes</label>
            <textarea id="net-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent p-2.5 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs">Cancel</button>
            <button type="submit" className="rounded-xl bg-[#0a66c2] px-4 py-2 text-xs font-semibold text-white">Save Connection</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
