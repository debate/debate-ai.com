"use client";

/**
 * @fileoverview Inline composer for sharing a story to the Forums News Feed.
 *
 * Uses the same validation limits as `POST /api/forums/news` so invalid links
 * or oversized text are caught before a round trip, and preserves the draft if
 * the server refuses the submission.
 *
 * @module debate-comments/forums/ui/NewNewsStoryForm
 */

import { useState, type FormEvent } from "react";

import {
  DEFAULT_FORUM_NEWS_TOPIC,
  FORUM_NEWS_TOPICS,
  MAX_NEWS_SOURCE_LENGTH,
  MAX_NEWS_SUMMARY_LENGTH,
  MAX_NEWS_TITLE_LENGTH,
  MAX_NEWS_URL_LENGTH,
  isForumNewsTopicId,
  type ForumNewsTopicId,
} from "../news-types";
import { parseNewsUrl } from "../news-validation";

export interface NewNewsStoryFormProps {
  onSubmit: (story: {
    title: string;
    summary: string;
    url?: string | null;
    sourceName?: string | null;
    topic: ForumNewsTopicId;
  }) => Promise<void>;
  defaultTopic?: ForumNewsTopicId;
  onCancel?: () => void;
  autoFocus?: boolean;
  className?: string;
}

export function NewNewsStoryForm({
  onSubmit,
  defaultTopic,
  onCancel,
  autoFocus = false,
  className,
}: NewNewsStoryFormProps) {
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [url, setUrl] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [topic, setTopic] = useState<ForumNewsTopicId>(defaultTopic ?? DEFAULT_FORUM_NEWS_TOPIC);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = title.trim().length > 0 && summary.trim().length > 0 && !submitting;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;

    const checkedUrl = parseNewsUrl(url);
    if (!checkedUrl.ok) {
      setError(checkedUrl.error);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        title: title.trim(),
        summary: summary.trim(),
        url: checkedUrl.value,
        sourceName: sourceName.trim() || null,
        topic,
      });
      setTitle("");
      setSummary("");
      setUrl("");
      setSourceName("");
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not share your story.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={className}>
      <div className="flex flex-col gap-2.5">
        <div>
          <label className="sr-only" htmlFor="forum-news-title">
            Story headline
          </label>
          <input
            id="forum-news-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={MAX_NEWS_TITLE_LENGTH}
            placeholder="Headline — what should debaters read today?"
            disabled={submitting}
            autoFocus={autoFocus}
            className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground outline-none transition-colors placeholder:font-normal placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </div>

        <div>
          <label className="sr-only" htmlFor="forum-news-summary">
            Story summary
          </label>
          <textarea
            id="forum-news-summary"
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            maxLength={MAX_NEWS_SUMMARY_LENGTH}
            rows={3}
            placeholder="Summarize the key takeaway or why it matters for upcoming rounds."
            disabled={submitting}
            className="w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label className="sr-only" htmlFor="forum-news-url">
              Source URL (optional)
            </label>
            <input
              id="forum-news-url"
              type="text"
              inputMode="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              maxLength={MAX_NEWS_URL_LENGTH}
              placeholder="Source link (optional — https://… or /topics)"
              disabled={submitting}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </div>
          <div>
            <label className="sr-only" htmlFor="forum-news-source">
              Source name (optional)
            </label>
            <input
              id="forum-news-source"
              value={sourceName}
              onChange={(event) => setSourceName(event.target.value)}
              maxLength={MAX_NEWS_SOURCE_LENGTH}
              placeholder="Source label (optional — auto-filled from link)"
              disabled={submitting}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
          <label className="mr-auto flex items-center gap-2 text-xs text-muted-foreground">
            <span>Topic</span>
            <select
              aria-label="Story topic"
              value={topic}
              onChange={(event) => {
                if (isForumNewsTopicId(event.target.value)) setTopic(event.target.value);
              }}
              disabled={submitting}
              className="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {FORUM_NEWS_TOPICS.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>

          {summary.length > MAX_NEWS_SUMMARY_LENGTH - 80 ? (
            <span className="text-xs tabular-nums text-muted-foreground">
              {MAX_NEWS_SUMMARY_LENGTH - summary.length} left
            </span>
          ) : null}

          {onCancel ? (
            <button
              type="button"
              onClick={onCancel}
              disabled={submitting}
              className="h-9 rounded-full px-4 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              Cancel
            </button>
          ) : null}

          <button
            type="submit"
            disabled={!canSubmit}
            className="h-9 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {submitting ? "Sharing…" : "Share story"}
          </button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}
