"use client";

/**
 * @fileoverview The box a comment is typed into — used both for a new top-level
 * comment and, in its `compact` form, for a reply.
 *
 * The root composer starts as a single quiet line and only grows into a real
 * textarea once it is focused, which is the YouTube/Instagram shape: the page
 * does not open with a wall of empty input boxes above the conversation. The
 * reply composer is always open, because it is only ever opened on purpose.
 *
 * While a comment is being sent the box is read-only and can't send again, so a
 * double click posts once. If it isn't posted, the text stays and the reason
 * shows under it.
 *
 * @module CommentComposer
 */

import { useId, useRef, useState, type KeyboardEvent } from "react";

import { cn } from "./cn";
import { MAX_COMMENT_BODY_LENGTH } from "./types";

export interface CommentComposerProps {
  placeholder: string;
  submitLabel: string;
  /** A reply: single-line height, always open, with a Cancel beside it. */
  compact?: boolean;
  submitting?: boolean;
  disabled?: boolean;
  /** Rejects with an `Error` whose message can be shown when nothing was posted. */
  onSubmit: (body: string) => Promise<void>;
  onCancel?: () => void;
  className?: string;
  autoFocus?: boolean;
}

export function CommentComposer({
  placeholder,
  submitLabel,
  compact = false,
  submitting = false,
  disabled = false,
  onSubmit,
  onCancel,
  className,
  autoFocus = false,
}: CommentComposerProps) {
  const [body, setBody] = useState("");
  const [focused, setFocused] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Two clicks can land before `sending` re-renders the button.
  const sendingRef = useRef(false);
  const inputId = useId();
  const errorId = useId();

  const busy = submitting || sending;
  const trimmed = body.trim();
  const canSubmit = trimmed.length > 0 && !busy && !disabled;
  // The root composer hides its buttons until it is in use; a reply composer
  // shows them from the first keystroke so the way out is always visible.
  const revealed = compact || focused || body.length > 0;
  const remaining = MAX_COMMENT_BODY_LENGTH - body.length;

  async function submit() {
    if (!canSubmit || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    try {
      await onSubmit(trimmed);
      setBody("");
      setFocused(false);
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "Could not post your comment.");
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter is a newline — except in the compact composer,
    // where a single Enter is a newline and the send key is the one nobody
    // discovers. Both submit on Ctrl/Cmd+Enter, so the muscle memory works.
    const submitCombo = (event.metaKey || event.ctrlKey) && event.key === "Enter";
    const plainEnter = !compact && !event.shiftKey && event.key === "Enter";
    if (!submitCombo && !plainEnter) return;
    event.preventDefault();
    void submit();
  }

  function cancel() {
    setBody("");
    setFocused(false);
    setError(null);
    onCancel?.();
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <textarea
        id={inputId}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        rows={compact ? 1 : revealed ? 3 : 1}
        maxLength={MAX_COMMENT_BODY_LENGTH}
        disabled={disabled}
        readOnly={sending}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        autoFocus={autoFocus}
        aria-label={placeholder}
        className={cn(
          "w-full resize-none rounded-md bg-transparent px-0 text-sm leading-6",
          "text-foreground placeholder:text-muted-foreground",
          "border-0 border-b border-border bg-transparent shadow-none outline-none",
          "transition-colors focus:border-foreground/40",
          compact ? "min-h-9 pb-1" : "min-h-9",
        )}
      />

      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {revealed && (
        <div className="flex items-center justify-end gap-2">
          {remaining < 500 && (
            <span
              className={cn(
                "mr-auto text-xs tabular-nums",
                remaining < 0 ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {remaining}
            </span>
          )}

          <button
            type="button"
            onClick={cancel}
            disabled={busy}
            className={cn(
              "h-9 rounded-full px-4 text-sm font-medium text-muted-foreground",
              "transition-colors hover:text-foreground disabled:opacity-50",
            )}
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canSubmit}
            className={cn(
              "h-9 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground",
              "transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40",
            )}
          >
            {busy ? "Posting…" : submitLabel}
          </button>
        </div>
      )}
    </div>
  );
}
