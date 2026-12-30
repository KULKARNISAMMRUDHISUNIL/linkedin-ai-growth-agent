import React, { useEffect, useState } from "react";
import { ArrowRight, ExternalLink, RefreshCw, X } from "lucide-react";
import { Button, EmptyState, PageHeader } from "../components/ui";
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
      <PageHeader
        title="Ideas"
        subtitle="Post angles drawn from your knowledge base, network, and reading."
      >
        <Button
          variant="primary"
          onClick={handleGenerateMore}
          disabled={generating}
        >
          <RefreshCw className={`h-4 w-4 ${generating ? "animate-spin" : ""}`} />
          {generating ? "Generating Ideas..." : "Generate Fresh Ideas"}
        </Button>
      </PageHeader>

      {loading ? (
        <EmptyState>
          Loading personalized ideas...
        </EmptyState>
      ) : ideas.length === 0 ? (
        <EmptyState>
          No active ideas right now. Generate a fresh set to get started.
        </EmptyState>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {ideas.map((idea) => (
            <article key={idea.id} className="surface-card flex flex-col justify-between p-6">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[12px] font-medium capitalize">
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

                <h2 className="text-[19px] font-semibold leading-snug tracking-tight">{idea.topic}</h2>

                <div className="subtle-panel p-4">
                  <div className="text-xs text-[var(--text-secondary)]">Opening hook</div>
                  <p className="mt-1 text-sm">“{idea.suggested_hook}”</p>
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
                      Recommended reading
                    </div>
                    {idea.reading_links.map((link, idx) => (
                      <a
                        key={idx}
                        href={link.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between -mx-2.5 rounded-lg px-2.5 py-1.5 text-xs hover:bg-[var(--bg-subtle)]"
                      >
                        <span className="truncate pr-2">
                          {link.title}{" "}
                          <span className="text-[var(--text-secondary)]">({link.source})</span>
                        </span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                      </a>
                    ))}
                  </div>
                )}
              </div>

              <Button
                onClick={() => onConvertToPost(idea.topic)}
                className="mt-4 w-full"
              >
                Turn into Post <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
