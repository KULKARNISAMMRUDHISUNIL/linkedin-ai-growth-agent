import React, { useEffect, useState } from "react";
import { ArrowRight, BookOpen, ExternalLink, Lightbulb, RefreshCw, X } from "lucide-react";
import { api } from "../lib/api";

interface IdeaItem {
  id: number;
  topic: string;
  category: string;
  why_relevant: string;
  suggested_hook: string;
  storytelling_angle: string;
  reading_links: Array<{ title: string; url: string; source: string }>;
}

export function IdeasPage({ onConvertToPost }: { onConvertToPost: (topic: string) => void }) {
  const [ideas, setIdeas] = useState<IdeaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  async function load() {
    setLoading(true);
    try {
      setIdeas(await api.get<IdeaItem[]>("/ideas"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleGenerateMore() {
    setGenerating(true);
    try {
      await api.post("/ideas/generate");
      await load();
    } finally {
      setGenerating(false);
    }
  }

  async function handleDismiss(id: number) {
    await api.post(`/ideas/${id}/dismiss`);
    setIdeas((prev) => prev.filter((i) => i.id !== id));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Content Ideas & Reading</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Personalized post angles grounded in your Knowledge Base, network discussions, and credible tech reading.
          </p>
        </div>
        <button
          type="button"
          onClick={handleGenerateMore}
          disabled={generating}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0a66c2] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#004182] disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${generating ? "animate-spin" : ""}`} />
          {generating ? "Generating Ideas..." : "Generate Fresh Ideas"}
        </button>
      </div>

      {loading ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
          Loading personalized ideas...
        </div>
      ) : ideas.length === 0 ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
          No active ideas right now. Click "Generate Fresh Ideas" above!
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {ideas.map((idea) => (
            <article key={idea.id} className="surface-card flex flex-col justify-between p-5">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lightbulb className="h-4 w-4 shrink-0 text-amber-500" />
                    <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium capitalize">
                      {idea.category.replace("_", " ")}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDismiss(idea.id)}
                    aria-label="Dismiss idea"
                    className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <h2 className="text-base font-bold leading-snug">{idea.topic}</h2>

                <div className="subtle-panel p-3 text-xs">
                  <div className="font-semibold">Suggested Opening Hook</div>
                  <p className="mt-1 italic text-[var(--text-secondary)]">"{idea.suggested_hook}"</p>
                </div>

                <div className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                  <p>
                    <strong className="text-[var(--text-primary)]">Why relevant: </strong>
                    {idea.why_relevant}
                  </p>
                  <p>
                    <strong className="text-[var(--text-primary)]">Storytelling angle: </strong>
                    {idea.storytelling_angle}
                  </p>
                </div>

                {idea.reading_links?.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center gap-1 text-xs font-semibold">
                      <BookOpen className="h-3.5 w-3.5 text-[#0a66c2]" /> Recommended Reading
                    </div>
                    {idea.reading_links.map((link, idx) => (
                      <a
                        key={idx}
                        href={link.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs hover:bg-[var(--bg-subtle)]"
                      >
                        <span className="truncate pr-2">
                          {link.title}{" "}
                          <span className="text-[var(--text-secondary)]">({link.source})</span>
                        </span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#0a66c2]" />
                      </a>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => onConvertToPost(idea.topic)}
                className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--text-primary)] px-4 py-2.5 text-xs font-semibold text-[var(--bg-canvas)] hover:opacity-90"
              >
                Turn into LinkedIn Post <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
