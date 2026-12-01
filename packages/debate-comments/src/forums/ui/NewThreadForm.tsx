"use client";

/**
 * @fileoverview The form that opens a forum thread: a title, an opening post,
 * and a button.
 *
 * Both fields are always visible rather than hidden behind a disclosure. A
 * thread is a title *and* a post — there is no useful half-formed state of it —
 * so a collapsed "start a thread" affordance would only add a click to the one
 * action on this page that a signed-in member came to take.
 *
 * The character counters are the server's limits (`lib/forums/types.ts`), not
 * this form's: the API is what refuses the post, and a counter showing a
 * different number from the one that rejects you is worse than none.
 *
 * Staff-only channels (Announcements) are left out of the picker for members,
 * since the server would refuse the post anyway.
 */

import { useRef, useState, type FormEvent } from "react";

import { ForumMarkdownEditor } from "./ForumMarkdownEditor";
import {
  DEFAULT_FORUM_CATEGORY,
  FORUM_CATEGORIES,
  MAX_THREAD_BODY_LENGTH,
  MAX_THREAD_TITLE_LENGTH,
  isForumCategoryId,
  isStaffOnlyCategory,
  type ForumCategoryId,
} from "../types";

export interface NewThreadFormProps {
  /** Resolves once the thread is stored; the form clears itself and the feed grows a row. */
  onSubmit: (thread: { title: string; body: string; category: ForumCategoryId }) => Promise<void>;
  /** The board picked when the form opens — the one being browsed, if any. */
  defaultCategory?: ForumCategoryId;
  /** Moderators may post in staff-only channels. */
  canModerate?: boolean;
  /** Shows a Cancel button. */
  onCancel?: () => void;
  autoFocus?: boolean;
  className?: string;
}

export function NewThreadForm({
  onSubmit,
  defaultCategory,
  canModerate = false,
  onCancel,
  autoFocus = false,
  className,
}: NewThreadFormProps) {
  const categories = FORUM_CATEGORIES.filter((entry) => canModerate || !isStaffOnlyCategory(entry.id));
  const [category, setCategory] = useState<ForumCategoryId>(
    defaultCategory && (canModerate || !isStaffOnlyCategory(defaultCategory))
      ? defaultCategory
      : DEFAULT_FORUM_CATEGORY,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = title.trim().length > 0 && body.trim().length > 0 && !submitting;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({ title: title.trim(), body: body.trim(), category });
      setTitle("");
      setBody("");
    } catch (cause: unknown) {
      // The text is deliberately left in place: a post rejected at the far end
      // is the one case where clearing the box costs the writer their words.
      setError(cause instanceof Error ? cause.message : "Could not post your thread.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className={className}>
      <div className="flex flex-col gap-2">
        <label className="sr-only" htmlFor="forum-thread-title">
          Thread title
        </label>
        <input
          id="forum-thread-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={MAX_THREAD_TITLE_LENGTH}
          placeholder="Title — the claim, the question, the round you are stuck on"
          disabled={submitting}
          autoFocus={autoFocus}
          className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground outline-none transition-colors placeholder:font-normal placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />

        <label className="sr-only" htmlFor="forum-thread-body">
          Opening post
        </label>
        <ForumMarkdownEditor
          id="forum-thread-body"
          label="Opening post"
          value={body}
          onChange={setBody}
          maxLength={MAX_THREAD_BODY_LENGTH}
          rows={5}
          placeholder="Open the thread — what you tried, what you found, what you want to know."
          disabled={submitting}
          onSubmitShortcut={() => formRef.current?.requestSubmit()}
        />

        <div className="flex flex-wrap items-center justify-end gap-2">
          <label className="mr-auto flex items-center gap-2 text-xs text-muted-foreground">
            <span>Category</span>
            <select
              value={category}
              onChange={(event) => {
                if (isForumCategoryId(event.target.value)) setCategory(event.target.value);
              }}
              disabled={submitting}
              className="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {categories.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>

          {title.length > MAX_THREAD_TITLE_LENGTH - 20 ? (
            <span className="text-xs tabular-nums text-muted-foreground">
              {MAX_THREAD_TITLE_LENGTH - title.length}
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
            {submitting ? "Posting…" : "Post thread"}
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
