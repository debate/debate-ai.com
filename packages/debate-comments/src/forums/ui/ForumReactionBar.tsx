"use client";

/**
 * @fileoverview A post's emoji reactions: one chip per emoji with its count
 * (highlighted when the reader is one of them), and a button that opens the
 * palette to add another. Clicking a chip toggles the reader's own reaction.
 *
 * The bar holds no data: the post's owner applies the change optimistically
 * and settles it with the server's tally (see `onToggle`).
 *
 * @module debate-comments/forums/ui/ForumReactionBar
 */

import { useEffect, useRef, useState } from "react";
import { SmilePlus } from "lucide-react";

import { cn } from "../../cn";
import { FORUM_REACTIONS, type ForumReactionEmoji, type ForumReactionSummary } from "../types";

export interface ForumReactionBarProps {
  reactions: readonly ForumReactionSummary[];
  /** Signed in: chips toggle and the picker is offered. Signed out: chips are read-only. */
  canReact: boolean;
  onToggle: (emoji: ForumReactionEmoji) => void;
  className?: string;
}

/** The reactions after the reader toggles `emoji`, before the server confirms. */
export function applyReactionToggle(
  reactions: readonly ForumReactionSummary[],
  emoji: ForumReactionEmoji,
): ForumReactionSummary[] {
  const existing = reactions.find((reaction) => reaction.emoji === emoji);
  if (!existing) {
    const next = [...reactions, { emoji, count: 1, viewerReacted: true }];
    return next.sort((a, b) => FORUM_REACTIONS.indexOf(a.emoji) - FORUM_REACTIONS.indexOf(b.emoji));
  }
  const count = existing.viewerReacted ? existing.count - 1 : existing.count + 1;
  return reactions
    .map((reaction) => (reaction.emoji === emoji ? { emoji, count, viewerReacted: !existing.viewerReacted } : reaction))
    .filter((reaction) => reaction.count > 0);
}

export function ForumReactionBar({ reactions, canReact, onToggle, className }: ForumReactionBarProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) setPickerOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPickerOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [pickerOpen]);

  if (reactions.length === 0 && !canReact) return null;

  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      {reactions.map((reaction) => (
        <button
          key={reaction.emoji}
          type="button"
          disabled={!canReact}
          onClick={() => onToggle(reaction.emoji)}
          aria-pressed={reaction.viewerReacted}
          aria-label={`${reaction.emoji} ${reaction.count}${reaction.viewerReacted ? ", including you" : ""}`}
          className={cn(
            "inline-flex h-7 items-center gap-1 rounded-full border px-2 text-xs tabular-nums transition-colors disabled:cursor-default",
            reaction.viewerReacted
              ? "border-primary/60 bg-primary/10 text-foreground"
              : "border-border bg-background text-muted-foreground enabled:hover:bg-accent",
          )}
        >
          <span aria-hidden="true">{reaction.emoji}</span>
          <span>{reaction.count}</span>
        </button>
      ))}

      {canReact ? (
        <div ref={pickerRef} className="relative">
          <button
            type="button"
            onClick={() => setPickerOpen((open) => !open)}
            aria-expanded={pickerOpen}
            aria-haspopup="true"
            aria-label="Add reaction"
            title="Add reaction"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <SmilePlus className="h-4 w-4" aria-hidden="true" />
          </button>
          {pickerOpen ? (
            <div
              role="menu"
              aria-label="Reactions"
              className="absolute bottom-full left-0 z-20 mb-1 flex gap-0.5 rounded-lg border border-border bg-popover p-1 shadow-lg"
            >
              {FORUM_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  role="menuitem"
                  aria-label={`React with ${emoji}`}
                  onClick={() => {
                    onToggle(emoji);
                    setPickerOpen(false);
                  }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-lg transition-transform hover:scale-110 hover:bg-accent"
                >
                  {emoji}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
