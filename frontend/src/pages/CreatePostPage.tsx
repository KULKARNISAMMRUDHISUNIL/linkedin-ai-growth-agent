import React, { useEffect, useState } from "react";
import {
  CalendarPlus,
  ImagePlus,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  Wand2,
  Save,
  X,
} from "lucide-react";
import { LinkedInPreview } from "../components/LinkedInPreview";
import { api } from "../lib/api";
import { PostApproach } from "../types";

interface CreatePostPageProps {
  authorName: string;
  authorHeadline: string;
  defaultTimezone: string;
  isConnected: boolean;
  prefillTopic?: string;
  onPostScheduledOrPublished: () => void;
}

const QUICK_PROMPTS = [
  "Completed a new AI project",
  "Attended a technical event",
  "Learned something interesting about AI",
  "Won a hackathon or competition",
  "Started an internship",
  "Behind-the-scenes debugging story",
];

export function CreatePostPage({
  authorName,
  authorHeadline,
  defaultTimezone,
  isConnected,
  prefillTopic,
  onPostScheduledOrPublished,
}: CreatePostPageProps) {
  const [topic, setTopic] = useState(prefillTopic || "");
  const [contextNotes, setContextNotes] = useState("");
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [refining, setRefining] = useState(false);

  const [approaches, setApproaches] = useState<PostApproach[]>([]);
  const [activeApproach, setActiveApproach] = useState<"professional" | "storytelling" | "creative">("storytelling");
  const [editedContent, setEditedContent] = useState("");
  const [followUpQuestions, setFollowUpQuestions] = useState<string[]>([]);
  const [visionSummary, setVisionSummary] = useState<{
    detected_setting?: string;
    visual_observations?: string[];
    clarifying_questions?: string[];
    engine?: string;
  } | null>(null);
  const [kbGrounded, setKbGrounded] = useState<Array<{ id: number; title: string; entry_type: string }>>([]);
  const [engineUsed, setEngineUsed] = useState("");

  // Scheduling state
  const [scheduleDateTime, setScheduleDateTime] = useState(() => {
    const dt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    dt.setMinutes(0, 0, 0);
    return new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [timezone, setTimezone] = useState(defaultTimezone || "Asia/Kolkata");
  const [requireApproval, setRequireApproval] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (prefillTopic) setTopic(prefillTopic);
  }, [prefillTopic]);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    setErrorMsg("");
    try {
      const form = new FormData();
      Array.from(files).forEach((f) => form.append("files", f));
      const res = await api.post<{ media_urls: string[] }>("/uploads", form);
      setMediaUrls((prev) => [...prev, ...res.media_urls]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Image upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function handleGenerate(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!topic.trim()) {
      setErrorMsg("Enter a topic or upload photos with a brief description first.");
      return;
    }
    setGenerating(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await api.post<{
        follow_up_questions: string[];
        approaches: PostApproach[];
        kb_grounded: Array<{ id: number; title: string; entry_type: string }>;
        vision_analysis: typeof visionSummary;
        engine: string;
      }>("/posts/generate", {
        topic,
        context_notes: contextNotes,
        media_urls: mediaUrls,
        analyze_images: mediaUrls.length > 0,
      });
      setApproaches(res.approaches);
      setFollowUpQuestions(res.follow_up_questions || []);
      setKbGrounded(res.kb_grounded || []);
      setVisionSummary(res.vision_analysis || null);
      setEngineUsed(res.engine || "");
      const chosen =
        res.approaches.find((a) => a.approach === activeApproach) || res.approaches[0];
      if (chosen) {
        setActiveApproach(chosen.approach);
        setEditedContent(chosen.full_content);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Generation failed.");
    } finally {
      setGenerating(false);
    }
  }

  function selectApproach(approachName: "professional" | "storytelling" | "creative") {
    setActiveApproach(approachName);
    const found = approaches.find((a) => a.approach === approachName);
    if (found) setEditedContent(found.full_content);
  }

  async function handleRefine(action: "regenerate" | "shorten" | "expand" | "tone_shift", targetTone = "") {
    if (!editedContent.trim()) return;
    setRefining(true);
    setErrorMsg("");
    try {
      const res = await api.post<{ content: string }>("/posts/refine", {
        content: editedContent,
        action,
        target_tone: targetTone,
      });
      setEditedContent(res.content);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Refinement failed.");
    } finally {
      setRefining(false);
    }
  }

  async function handleSaveDraft() {
    if (!editedContent.trim()) return;
    setSubmitting(true);
    setErrorMsg("");
    try {
      await api.post("/posts/drafts", {
        topic: topic || "Untitled Post",
        context_notes: contextNotes,
        approach: activeApproach,
        full_content: editedContent,
        media_urls: mediaUrls,
        status: "draft",
      });
      setStatusMsg("Saved to Drafts in Content Calendar.");
      onPostScheduledOrPublished();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save draft.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSchedule() {
    if (!editedContent.trim()) return;
    setSubmitting(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await api.post("/calendar/schedule", {
        topic: topic || "General",
        content: editedContent,
        media_urls: mediaUrls,
        scheduled_for_iso: scheduleDateTime,
        timezone,
        require_final_approval: requireApproval,
        is_approved: !requireApproval,
      });
      setStatusMsg(`Scheduled for ${scheduleDateTime} (${timezone}).`);
      onPostScheduledOrPublished();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Scheduling failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePublishNow() {
    if (!editedContent.trim()) return;
    setSubmitting(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await api.post<{ message: string; is_simulated: boolean }>("/posts/publish-now", {
        topic: topic || "General",
        content: editedContent,
        media_urls: mediaUrls,
      });
      setStatusMsg(res.message);
      onPostScheduledOrPublished();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Publishing failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Create Post</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          What would you like to talk about today? Your AI voice profile and Knowledge Base guide every draft.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left column: Prompt + Photo + AI Approaches + Editor */}
        <div className="space-y-5 xl:col-span-7">
          <form onSubmit={handleGenerate} className="surface-card space-y-4 p-5">
            <div>
              <label htmlFor="post-topic" className="mb-1.5 block text-sm font-semibold">
                What would you like to talk about today?
              </label>
              <input
                id="post-topic"
                type="text"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing && (e.ctrlKey || e.metaKey)) {
                    handleGenerate();
                  }
                }}
                placeholder="e.g., Built a latency monitor for our robotics prototype..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3.5 py-2.5 text-sm"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp}
                    type="button"
                    onClick={() => setTopic(qp)}
                    className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                  >
                    {qp}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="post-context" className="mb-1.5 block text-sm font-medium">
                Real Context / Key Details (optional — prevents any AI guesswork)
              </label>
              <textarea
                id="post-context"
                rows={3}
                value={contextNotes}
                onChange={(e) => setContextNotes(e.target.value)}
                placeholder="Share what actually happened, specific numbers, collaborators, or the lesson you walked away with..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-sm font-medium">Upload Photographs (Multi-photo supported)</span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)]">
                  <ImagePlus className="h-3.5 w-3.5" />
                  {uploading ? "Uploading..." : "Add Photos"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>
              {mediaUrls.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {mediaUrls.map((url) => (
                    <div key={url} className="relative h-20 w-28 overflow-hidden rounded-lg border border-[var(--border-subtle)]">
                      <img src={url} alt="Uploaded preview" className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setMediaUrls((prev) => prev.filter((u) => u !== url))}
                        aria-label="Remove uploaded photo"
                        className="absolute right-1 top-1 rounded-full bg-black/65 p-1 text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={generating}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0a66c2] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#004182] disabled:opacity-60"
            >
              {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {generating ? "Analyzing voice, KB & photos..." : "Generate 3 Personalized Approaches"}
            </button>
          </form>

          {/* Vision AI observations & Follow-up prompts */}
          {(visionSummary || followUpQuestions.length > 0 || kbGrounded.length > 0) && (
            <div className="surface-card space-y-3 p-4 text-xs">
              {engineUsed && (
                <div className="text-[var(--text-secondary)]">
                  Generated with <span className="font-semibold">{engineUsed}</span>
                  {kbGrounded.length > 0 &&
                    ` · Grounded in KB: ${kbGrounded.map((k) => k.title).join(", ")}`}
                </div>
              )}
              {visionSummary && visionSummary.visual_observations && (
                <div className="subtle-panel p-3">
                  <div className="font-semibold">Photo Vision Observations ({visionSummary.engine}):</div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[var(--text-secondary)]">
                    {visionSummary.visual_observations.map((obs, idx) => (
                      <li key={idx}>{obs}</li>
                    ))}
                  </ul>
                </div>
              )}
              {(followUpQuestions.length > 0 || (visionSummary?.clarifying_questions?.length ?? 0) > 0) && (
                <div className="subtle-panel p-3">
                  <div className="font-semibold">Optional Follow-ups (add to Context above & regenerate):</div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[var(--text-secondary)]">
                    {[...followUpQuestions, ...(visionSummary?.clarifying_questions || [])].map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* 3 Approaches + Editor */}
          <div className="surface-card space-y-4 p-5">
            {approaches.length > 0 && (
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--bg-subtle)] p-1">
                {approaches.map((a) => (
                  <button
                    key={a.approach}
                    type="button"
                    onClick={() => selectApproach(a.approach)}
                    className={`rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                      activeApproach === a.approach
                        ? "bg-[var(--bg-surface)] shadow-sm"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            )}

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="post-editor" className="text-sm font-semibold">
                  Editable Post Content
                </label>
                <span className="text-xs text-[var(--text-secondary)]">
                  {editedContent.trim() ? `${editedContent.trim().split(/\s+/).length} words` : "0 words"}
                </span>
              </div>
              <textarea
                id="post-editor"
                rows={11}
                value={editedContent}
                onChange={(e) => setEditedContent(e.target.value)}
                placeholder="Generate an approach above or write directly..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent p-3.5 text-sm leading-relaxed"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={refining || !editedContent}
                onClick={() => handleRefine("regenerate")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)] disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Regenerate
              </button>
              <button
                type="button"
                disabled={refining || !editedContent}
                onClick={() => handleRefine("shorten")}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)] disabled:opacity-50"
              >
                Shorten
              </button>
              <button
                type="button"
                disabled={refining || !editedContent}
                onClick={() => handleRefine("expand")}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)] disabled:opacity-50"
              >
                Expand
              </button>
              <button
                type="button"
                disabled={refining || !editedContent}
                onClick={() => handleRefine("tone_shift", "technical")}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)] disabled:opacity-50"
              >
                <Wand2 className="h-3.5 w-3.5" /> More Technical
              </button>
              <button
                type="button"
                disabled={refining || !editedContent}
                onClick={() => handleRefine("tone_shift", "reflective")}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)] disabled:opacity-50"
              >
                More Reflective
              </button>
            </div>
          </div>
        </div>

        {/* Right column: Realistic Preview + Schedule & Publish */}
        <div className="space-y-5 xl:col-span-5">
          <LinkedInPreview
            authorName={authorName}
            authorHeadline={authorHeadline}
            content={editedContent}
            mediaUrls={mediaUrls}
            isConnected={isConnected}
          />

          <div className="surface-card space-y-4 p-5">
            <h2 className="text-base font-semibold">Schedule & Publish</h2>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="sched-dt" className="mb-1 block text-xs font-medium">
                  Publish Date & Time
                </label>
                <input
                  id="sched-dt"
                  type="datetime-local"
                  value={scheduleDateTime}
                  onChange={(e) => setScheduleDateTime(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="sched-tz" className="mb-1 block text-xs font-medium">
                  Timezone
                </label>
                <select
                  id="sched-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="UTC">UTC</option>
                  <option value="America/New_York">America/New_York</option>
                  <option value="America/Los_Angeles">America/Los_Angeles</option>
                  <option value="Europe/London">Europe/London</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={requireApproval}
                onChange={(e) => setRequireApproval(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              Require final manual approval before scheduled auto-publish
            </label>

            {errorMsg && (
              <div role="alert" className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                {errorMsg}
              </div>
            )}
            {statusMsg && (
              <div role="status" aria-live="polite" className="rounded-xl bg-emerald-500/10 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-400">
                {statusMsg}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={submitting || !editedContent}
                onClick={handleSaveDraft}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-3 py-2.5 text-xs font-semibold hover:bg-[var(--bg-subtle)] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" /> Save Draft
              </button>
              <button
                type="button"
                disabled={submitting || !editedContent}
                onClick={handleSchedule}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--text-primary)] px-3 py-2.5 text-xs font-semibold text-[var(--bg-canvas)] hover:opacity-90 disabled:opacity-50"
              >
                <CalendarPlus className="h-3.5 w-3.5" /> Schedule
              </button>
              <button
                type="button"
                disabled={submitting || !editedContent}
                onClick={handlePublishNow}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#0a66c2] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#004182] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Publish to LinkedIn Now
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
