import React, { useState } from "react";
import { Globe, MessageSquare, Repeat2, Send, ThumbsUp } from "lucide-react";

interface LinkedInPreviewProps {
  authorName: string;
  authorHeadline: string;
  content: string;
  mediaUrls: string[];
  isConnected?: boolean;
}

export function LinkedInPreview({
  authorName,
  authorHeadline,
  content,
  mediaUrls,
  isConnected,
}: LinkedInPreviewProps) {
  const [expanded, setExpanded] = useState(false);
  const lines = content.split("\n");
  const isLong = content.length > 260 || lines.length > 5;
  const displayed =
    expanded || !isLong
      ? content
      : content.slice(0, 240).trimEnd() + "...";

  const initials = (authorName || "YN")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <article className="surface-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
        <span className="font-medium">LinkedIn Feed Preview</span>
        <span
          className={`rounded-full px-2 py-0.5 font-medium ${
            isConnected
              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
              : "bg-slate-500/15 text-[var(--text-secondary)]"
          }`}
        >
          {isConnected ? "Ready for LinkedIn" : "Connect LinkedIn to Publish"}
        </span>
      </div>

      <div className="p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0a66c2] text-sm font-semibold text-white">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{authorName || "Your Name"}</div>
            <div className="truncate text-xs text-[var(--text-secondary)]">
              {authorHeadline || "LinkedIn Profile"}
            </div>
            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
              <span>Just now</span>
              <span>·</span>
              <Globe className="h-3 w-3" />
            </div>
          </div>
        </div>

        <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">
          {displayed || (
            <span className="text-[var(--text-secondary)] italic">
              Your generated LinkedIn post will preview here...
            </span>
          )}
          {isLong && !expanded && (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="ml-1 text-xs font-medium text-[var(--text-secondary)] hover:underline"
            >
              see more
            </button>
          )}
        </div>

        {mediaUrls.length > 0 && (
          <div
            className={`mt-3 grid gap-1.5 overflow-hidden rounded-xl ${
              mediaUrls.length === 1 ? "grid-cols-1" : "grid-cols-2"
            }`}
          >
            {mediaUrls.slice(0, 4).map((url, idx) => (
              <div key={url + idx} className="relative aspect-video bg-[var(--bg-subtle)]">
                <img
                  src={url}
                  alt={`Uploaded attachment ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
                {idx === 3 && mediaUrls.length > 4 && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/55 text-lg font-semibold text-white">
                    +{mediaUrls.length - 4}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 grid grid-cols-4 border-t border-[var(--border-subtle)] pt-2 text-xs text-[var(--text-secondary)]">
          <div className="flex items-center justify-center gap-1.5 py-1.5">
            <ThumbsUp className="h-4 w-4" /> Like
          </div>
          <div className="flex items-center justify-center gap-1.5 py-1.5">
            <MessageSquare className="h-4 w-4" /> Comment
          </div>
          <div className="flex items-center justify-center gap-1.5 py-1.5">
            <Repeat2 className="h-4 w-4" /> Repost
          </div>
          <div className="flex items-center justify-center gap-1.5 py-1.5">
            <Send className="h-4 w-4" /> Send
          </div>
        </div>
      </div>
    </article>
  );
}
