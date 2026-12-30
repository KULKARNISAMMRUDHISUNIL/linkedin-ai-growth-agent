import React, { useEffect, useState } from "react";
import { RefreshCw, Upload } from "lucide-react";
import { ModalDialog } from "../components/ModalDialog";
import { Button, EmptyState, Notice, PageHeader, buttonClass } from "../components/ui";
import { api } from "../lib/api";

interface PersonalityProfile {
  writing_personality: string;
  preferred_tone: string;
  vocabulary_preferences: string[];
  common_expressions: string[];
  typical_post_structure: Record<string, string>;
  commenting_personality: Record<string, string | number>;
  topics_of_interest: string[];
  avoided_expressions: string[];
  opening_hooks: string[];
  emoji_usage: string;
  avg_post_length: number;
  avg_paragraph_length: number;
  hashtag_style: string;
  style_summary: string;
  samples_analyzed: number;
  last_trained_at: string | null;
}

export function PersonalityPage() {
  const [profile, setProfile] = useState<PersonalityProfile | null>(null);
  const [avoidedInput, setAvoidedInput] = useState("");
  const [toneInput, setToneInput] = useState("");
  const [retraining, setRetraining] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importTopic, setImportTopic] = useState("Artificial Intelligence");
  const [msg, setMsg] = useState("");

  async function load() {
    const res = await api.get<PersonalityProfile>("/personality");
    setProfile(res);
    setAvoidedInput((res.avoided_expressions || []).join(", "));
    setToneInput(res.preferred_tone || "");
  }

  useEffect(() => {
    load();
  }, []);

  async function handleRetrain() {
    setRetraining(true);
    try {
      const res = await api.post<{ samples_analyzed: number }>("/personality/retrain");
      setMsg(`Writing profile retrained across ${res.samples_analyzed} posts & comments.`);
      await load();
    } finally {
      setRetraining(false);
    }
  }

  async function handleSavePreferences(e: React.FormEvent) {
    e.preventDefault();
    await api.patch("/personality", {
      preferred_tone: toneInput,
      avoided_expressions: avoidedInput.split(",").map((s) => s.trim()).filter(Boolean),
    });
    setMsg("Voice guardrails saved.");
    load();
  }

  async function handleImportPosts(e: React.FormEvent) {
    e.preventDefault();
    const chunks = importText
      .split(/\n---+\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    await api.post("/linkedin/import-posts", {
      posts: chunks.map((content) => ({ content, topic: importTopic })),
    });
    setImportOpen(false);
    setImportText("");
    setMsg(`Imported ${chunks.length} historical post(s) and updated your AI Writing Profile.`);
    load();
  }

  async function handleImportArchive(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    const res = await api.post<{ imported: { posts: number; comments: number; connections: number } }>(
      "/linkedin/import-archive",
      form
    );
    setImportOpen(false);
    setMsg(
      `Imported LinkedIn archive: ${res.imported.posts} posts, ${res.imported.comments} comments, ${res.imported.connections} connections.`
    );
    load();
  }

  if (!profile) {
    return (
      <EmptyState>
        Loading AI Writing Personality...
      </EmptyState>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Writing Personality"
        subtitle={<>Learned from {profile.samples_analyzed} of your posts and comments.</>}
      >
        <Button
          onClick={() => setImportOpen(true)}
        >
          <Upload className="h-3.5 w-3.5" /> Import Past Posts
        </Button>
        <Button
          variant="primary"
          onClick={handleRetrain}
          disabled={retraining}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${retraining ? "animate-spin" : ""}`} />
          Retrain Style Model
        </Button>
      </PageHeader>

      {msg && (
        <Notice kind="ok">
          {msg}
        </Notice>
      )}

      <div className="surface-card p-6">
        <h2 className="text-[17px] font-semibold tracking-tight">Your voice</h2>
        <p className="mt-2 text-sm leading-relaxed">{profile.writing_personality}</p>
        <p className="mt-2 text-xs text-[var(--text-secondary)]">{profile.style_summary}</p>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="subtle-panel p-3 text-xs">
            <div className="text-[var(--text-secondary)]">Avg Post Length</div>
            <div className="mt-1 font-semibold">{profile.avg_post_length} words</div>
          </div>
          <div className="subtle-panel p-3 text-xs">
            <div className="text-[var(--text-secondary)]">Paragraph Rhythm</div>
            <div className="mt-1 font-semibold">~{profile.avg_paragraph_length} words</div>
          </div>
          <div className="subtle-panel p-3 text-xs">
            <div className="text-[var(--text-secondary)]">Emoji Usage</div>
            <div className="mt-1 font-semibold">{profile.emoji_usage}</div>
          </div>
          <div className="subtle-panel p-3 text-xs">
            <div className="text-[var(--text-secondary)]">Hashtag Style</div>
            <div className="mt-1 font-semibold">{profile.hashtag_style}</div>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="surface-card space-y-4 p-6">
          <h2 className="text-[17px] font-semibold tracking-tight">Post Structure & Vocabulary</h2>
          <div className="divide-y divide-[var(--border-subtle)] text-xs">
            {Object.entries(profile.typical_post_structure || {}).map(([k, v]) => (
              <div key={k} className="py-2.5">
                <span className="font-semibold capitalize">{k.replace("_", " ")}: </span>
                <span className="text-[var(--text-secondary)]">{v}</span>
              </div>
            ))}
          </div>
          <div>
            <div className="mb-1.5 text-xs font-semibold">Signature Vocabulary & Expressions</div>
            <div className="flex flex-wrap gap-1.5">
              {[...(profile.common_expressions || []), ...(profile.vocabulary_preferences || [])]
                .slice(0, 14)
                .map((word) => (
                  <span key={word} className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-[12px]">
                    {word}
                  </span>
                ))}
            </div>
          </div>
        </section>

        <section className="surface-card space-y-4 p-6">
          <h2 className="text-[17px] font-semibold tracking-tight">Commenting Personality</h2>
          <div className="divide-y divide-[var(--border-subtle)] text-xs">
            {Object.entries(profile.commenting_personality || {}).map(([k, v]) => (
              <div key={k} className="py-2.5">
                <span className="font-semibold capitalize">{k.replace(/_/g, " ")}: </span>
                <span className="text-[var(--text-secondary)]">{String(v)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <form onSubmit={handleSavePreferences} className="surface-card space-y-5 p-6">
        <h2 className="text-[17px] font-semibold tracking-tight">Tone & Anti-Cliché Exclusions</h2>
        <div>
          <label htmlFor="pref-tone" className="mb-1 block text-xs font-medium">Preferred Tone</label>
          <input id="pref-tone" value={toneInput} onChange={(e) => setToneInput(e.target.value)} className="field" />
        </div>
        <div>
          <label htmlFor="avoid-words" className="mb-1 block text-xs font-medium">
            Words & Expressions You Avoid (comma-separated — strictly stripped from AI output)
          </label>
          <textarea id="avoid-words" rows={2} value={avoidedInput} onChange={(e) => setAvoidedInput(e.target.value)} className="field" />
        </div>
        <Button variant="primary" type="submit">
          Save Voice Guardrails
        </Button>
      </form>

      <ModalDialog open={importOpen} onClose={() => setImportOpen(false)} title="Import Real LinkedIn History">
        <div className="space-y-4">
          <div className="subtle-panel space-y-2 p-3.5 text-xs">
            <div className="font-semibold">Option 1: Upload Official LinkedIn Data Export (.zip or .csv)</div>
            <p className="text-[var(--text-secondary)]">
              From LinkedIn Settings &rarr; Data Privacy &rarr; Get a copy of your data, upload your exported archive (.zip) or individual Shares.csv / Comments.csv / Connections.csv files.
            </p>
            <label className={buttonClass("primary", "sm", "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent")}>
              <Upload className="h-3.5 w-3.5" /> Choose ZIP or CSV File
              <input type="file" accept=".zip,.csv" onChange={handleImportArchive} className="sr-only" />
            </label>
          </div>

          <form onSubmit={handleImportPosts} className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
            <div className="text-xs font-semibold">Option 2: Paste Past LinkedIn Posts</div>
            <div>
              <label htmlFor="imp-topic" className="mb-1 block text-xs font-medium">Primary Topic</label>
              <input id="imp-topic" value={importTopic} onChange={(e) => setImportTopic(e.target.value)} className="field" />
            </div>
            <div>
              <label htmlFor="imp-text" className="mb-1 block text-xs font-medium">Posts Text (separate posts with ---)</label>
              <textarea id="imp-text" rows={6} required value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={"First past post...\n---\nSecond past post..."} className="field" />
            </div>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setImportOpen(false)}>Cancel</Button>
              <Button variant="primary" type="submit">Import &amp; Train</Button>
            </div>
          </form>
        </div>
      </ModalDialog>
    </div>
  );
}
