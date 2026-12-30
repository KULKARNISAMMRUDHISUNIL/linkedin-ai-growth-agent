import React, { useEffect, useState } from "react";
import { ChevronUp, ImagePlus, Loader2, Plus, RefreshCw, Sparkles, X } from "lucide-react";
import { LinkedInPreview } from "../components/LinkedInPreview";
import { Button, Notice, PageHeader, Popover, SegmentedControl, buttonClass } from "../components/ui";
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
  const [detailsOpen, setDetailsOpen] = useState(false);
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

  const wordCount = editedContent.trim() ? editedContent.trim().split(/\s+/).length : 0;
  const cannotRefine = refining || !editedContent;
  const followUps = [...followUpQuestions, ...(visionSummary?.clarifying_questions || [])];

  return (
    <div className="space-y-8">
      <PageHeader title="Create Post" />

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Writing area */}
        <div className="min-w-0 space-y-6 xl:col-span-7">
          <form onSubmit={handleGenerate} className="surface-card space-y-5 p-6">
            <div>
              <label htmlFor="post-topic" className="text-xs text-[var(--text-secondary)]">
                What would you like to talk about?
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
                placeholder="Built a latency monitor for our robotics prototype"
                className="field mt-2 text-[17px]"
              />
              <div className="mt-3 flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((qp) => (
                  <Button key={qp} size="sm" onClick={() => setTopic(qp)}>
                    {qp}
                  </Button>
                ))}
              </div>
            </div>

            {detailsOpen && (
              <div>
                <label htmlFor="post-context" className="text-xs text-[var(--text-secondary)]">
                  Real details the AI should stick to (optional)
                </label>
                <textarea
                  id="post-context"
                  rows={3}
                  value={contextNotes}
                  onChange={(e) => setContextNotes(e.target.value)}
                  placeholder="What happened, specific numbers, who you worked with, what you learned"
                  className="field mt-2"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button variant="ghost" aria-expanded={detailsOpen} onClick={() => setDetailsOpen((prev) => !prev)}>
                {detailsOpen ? <ChevronUp className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                {detailsOpen ? "Hide details" : contextNotes ? "Edit details" : "Add details"}
              </Button>
              <span className="ai-glow inline-flex">
                <Button variant="primary" size="lg" type="submit" disabled={generating} className="disabled:opacity-100">
                  {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {generating ? "Generating..." : "Generate"}
                </Button>
              </span>
            </div>
          </form>

          {/* Vision AI observations & follow-up prompts */}
          {(visionSummary || followUpQuestions.length > 0 || kbGrounded.length > 0) && (
            <div className="surface-card space-y-4 p-6 text-xs">
              {engineUsed && (
                <div className="text-[var(--text-secondary)]">
                  Generated with {engineUsed}
                  {kbGrounded.length > 0 && ` · Based on ${kbGrounded.map((k) => k.title).join(", ")}`}
                </div>
              )}
              {visionSummary?.visual_observations && (
                <div>
                  <div className="font-medium">Seen in your photos ({visionSummary.engine})</div>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-[var(--text-secondary)]">
                    {visionSummary.visual_observations.map((obs, idx) => (
                      <li key={idx}>{obs}</li>
                    ))}
                  </ul>
                </div>
              )}
              {followUps.length > 0 && (
                <div>
                  <div className="font-medium">Answer these in details, then generate again</div>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-[var(--text-secondary)]">
                    {followUps.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="surface-card space-y-5 p-6">
            {approaches.length > 0 && (
              <SegmentedControl
                label="Writing approach"
                value={activeApproach}
                onChange={selectApproach}
                options={approaches.map((a) => ({
                  value: a.approach,
                  label: a.approach.charAt(0).toUpperCase() + a.approach.slice(1),
                }))}
              />
            )}

            <div>
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <label htmlFor="post-editor">Your post</label>
                <span className="tabular-nums">{wordCount} words</span>
              </div>
              <textarea
                id="post-editor"
                rows={11}
                value={editedContent}
                onChange={(e) => setEditedContent(e.target.value)}
                placeholder="Generate a draft above, or start writing."
                className="mt-3 field-sizing-content min-h-72 w-full resize-none bg-transparent text-[17px] leading-[1.6] placeholder:text-[var(--text-secondary)] focus-visible:outline-none"
              />
            </div>

            {mediaUrls.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {mediaUrls.map((url) => (
                  <div key={url} className="relative h-20 w-28 overflow-hidden rounded-xl">
                    <img src={url} alt="Uploaded preview" className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setMediaUrls((prev) => prev.filter((u) => u !== url))}
                      aria-label="Remove uploaded photo"
                      className="absolute right-1 top-1 cursor-pointer rounded-full bg-black/65 p-1 text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div
            role="group"
            aria-label="Editing tools"
            className="glass sticky bottom-4 z-10 mx-auto flex w-fit max-w-full items-center rounded-full p-1.5 shadow-lg ring-1 ring-[var(--border-subtle)]"
          >
            <label
              className={buttonClass(
                "ghost",
                "md",
                "px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent"
              )}
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
              <span className="sr-only sm:not-sr-only">{uploading ? "Uploading..." : "Add photos"}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>
            <Button variant="ghost" className="px-3" disabled={cannotRefine} onClick={() => handleRefine("regenerate")}>
              <RefreshCw className={`h-4 w-4 ${refining ? "animate-spin" : ""}`} />
              <span className="sr-only sm:not-sr-only">Regenerate</span>
            </Button>
            <Button variant="ghost" className="px-3" disabled={cannotRefine} onClick={() => handleRefine("shorten")}>
              Shorten
            </Button>
            <Button variant="ghost" className="px-3" disabled={cannotRefine} onClick={() => handleRefine("expand")}>
              Expand
            </Button>
            <Popover
              trigger={
                <>
                  Tone <ChevronUp className="h-3.5 w-3.5" />
                </>
              }
              triggerClassName={buttonClass("ghost", "md", "px-3")}
              disabled={cannotRefine}
              panelClassName="bottom-full right-0 mb-3 w-44"
            >
              {(close) =>
                [
                  ["technical", "More technical"],
                  ["reflective", "More reflective"],
                ].map(([tone, label]) => (
                  <button
                    key={tone}
                    type="button"
                    onClick={() => {
                      close();
                      handleRefine("tone_shift", tone);
                    }}
                    className="block w-full cursor-pointer rounded-xl px-3 py-2 text-left hover:bg-black/[0.05] dark:hover:bg-white/10"
                  >
                    {label}
                  </button>
                ))
              }
            </Popover>
          </div>
        </div>

        {/* Preview and publishing, kept apart from the editing tools */}
        <div className="min-w-0 space-y-6 self-start xl:sticky xl:top-8 xl:col-span-5">
          <LinkedInPreview
            authorName={authorName}
            authorHeadline={authorHeadline}
            content={editedContent}
            mediaUrls={mediaUrls}
            isConnected={isConnected}
          />

          <section className="surface-card space-y-4 p-6">
            <h2 className="text-[17px] font-semibold tracking-tight">Publish</h2>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
              <div>
                <label htmlFor="sched-dt" className="mb-1.5 block text-xs text-[var(--text-secondary)]">
                  Date and time
                </label>
                <input
                  id="sched-dt"
                  type="datetime-local"
                  value={scheduleDateTime}
                  onChange={(e) => setScheduleDateTime(e.target.value)}
                  className="field"
                />
              </div>
              <div>
                <label htmlFor="sched-tz" className="mb-1.5 block text-xs text-[var(--text-secondary)]">
                  Timezone
                </label>
                <select
                  id="sched-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="field"
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="UTC">UTC</option>
                  <option value="America/New_York">America/New_York</option>
                  <option value="America/Los_Angeles">America/Los_Angeles</option>
                  <option value="Europe/London">Europe/London</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={requireApproval}
                onChange={(e) => setRequireApproval(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              Ask me before a scheduled post goes out
            </label>

            {errorMsg && <Notice kind="error">{errorMsg}</Notice>}
            {statusMsg && <Notice kind="ok">{statusMsg}</Notice>}

            <div className="flex flex-wrap gap-2">
              <Button className="flex-1 py-2.5" disabled={submitting || !editedContent} onClick={handleSaveDraft}>
                Save Draft
              </Button>
              <Button className="flex-1 py-2.5" disabled={submitting || !editedContent} onClick={handleSchedule}>
                Schedule
              </Button>
              <Button
                variant="primary"
                className="w-full py-2.5"
                disabled={submitting || !editedContent}
                onClick={handlePublishNow}
              >
                Publish to LinkedIn Now
              </Button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
