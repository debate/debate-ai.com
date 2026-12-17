"use client";

/**
 * @fileoverview The "…" menu on a forum post, and the dialog a report is
 * filed through.
 *
 * The menu only lists what the reader may do — edit and delete for the
 * author, report for everyone else signed in, pin / lock / delete for
 * moderators. The server enforces the same rules (`lib/forums/moderation.ts`);
 * hiding the rest just keeps the menu honest.
 *
 * @module debate-comments/forums/ui/ForumPostMenu
 */

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Flag, Link2, Lock, LockOpen, MoreHorizontal, Pencil, Pin, PinOff, Trash2, X } from "lucide-react";

import { cn } from "../../cn";
import { reportForumPost } from "../client";
import {
  FORUM_REPORT_REASONS,
  MAX_REPORT_DETAILS_LENGTH,
  type ForumReactionTarget,
  type ForumReportReason,
} from "../types";

export interface ForumPostMenuAction {
  id: string;
  label: string;
  icon: typeof Pencil;
  run: () => void;
  destructive?: boolean;
}

export interface ForumPostMenuProps {
  /** For the button's accessible name: "thread" or "reply". */
  targetLabel: string;
  isAuthor: boolean;
  canModerate: boolean;
  signedIn: boolean;
  /** Not offered on a deleted post. */
  deleted?: boolean;
  pinned?: boolean;
  locked?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  onReport?: () => void;
  onTogglePin?: () => void;
  onToggleLock?: () => void;
  onCopyLink?: () => void;
  className?: string;
}

/** The actions a reader is offered on a post, in menu order. */
export function forumPostActions({
  isAuthor,
  canModerate,
  signedIn,
  deleted = false,
  pinned = false,
  locked = false,
  onEdit,
  onDelete,
  onReport,
  onTogglePin,
  onToggleLock,
  onCopyLink,
}: Omit<ForumPostMenuProps, "targetLabel" | "className">): ForumPostMenuAction[] {
  const actions: ForumPostMenuAction[] = [];
  if (onCopyLink) actions.push({ id: "copy", label: "Copy link", icon: Link2, run: onCopyLink });
  if (deleted) return actions;
  if (isAuthor && onEdit) actions.push({ id: "edit", label: "Edit", icon: Pencil, run: onEdit });
  if (canModerate && onTogglePin) {
    actions.push({ id: "pin", label: pinned ? "Unpin" : "Pin to channel", icon: pinned ? PinOff : Pin, run: onTogglePin });
  }
  if (canModerate && onToggleLock) {
    actions.push({ id: "lock", label: locked ? "Unlock replies" : "Lock replies", icon: locked ? LockOpen : Lock, run: onToggleLock });
  }
  if (signedIn && !isAuthor && onReport) actions.push({ id: "report", label: "Report", icon: Flag, run: onReport });
  if ((isAuthor || canModerate) && onDelete) {
    actions.push({ id: "delete", label: "Delete", icon: Trash2, run: onDelete, destructive: true });
  }
  return actions;
}

export function ForumPostMenu({ targetLabel, className, ...props }: ForumPostMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const actions = forumPostActions(props);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (actions.length === 0) return null;

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More actions for this ${targetLabel}`}
        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-full z-30 mt-1 min-w-44 overflow-hidden rounded-md border border-border bg-popover py-1 text-sm shadow-lg"
        >
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                action.run();
              }}
              className={cn(
                "flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-accent",
                action.destructive ? "text-destructive" : "text-foreground",
              )}
            >
              <action.icon className="h-3.5 w-3.5" aria-hidden="true" />
              {action.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export interface ForumReportDialogProps {
  targetType: ForumReactionTarget;
  targetId: string;
  onClose: () => void;
  /** Called after the report is stored (or was already on file). */
  onReported?: (result: { duplicate: boolean }) => void;
}

export function ForumReportDialog({ targetType, targetId, onClose, onReported }: ForumReportDialogProps) {
  const [reason, setReason] = useState<ForumReportReason>("spam");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<null | { duplicate: boolean }>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await reportForumPost({ targetType, targetId, reason, details: details.trim() || undefined });
      setDone({ duplicate: result.duplicate });
      onReported?.({ duplicate: result.duplicate });
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not send your report.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="forum-report-title">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/50" />
      <div className="relative w-full max-w-md rounded-t-xl border border-border bg-background p-4 shadow-xl sm:rounded-xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="forum-report-title" className="text-base font-semibold text-foreground">
            Report this {targetType === "thread" ? "thread" : "reply"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {done ? (
          <div className="flex flex-col gap-3 text-sm">
            <p role="status" className="text-foreground">
              {done.duplicate
                ? "You've already reported this post. The moderators have it."
                : "Thanks — the moderators will take a look."}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="h-9 self-end rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3 text-sm">
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1 text-xs font-medium text-muted-foreground">What's wrong with it?</legend>
              {FORUM_REPORT_REASONS.map((entry) => (
                <label key={entry.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent/60">
                  <input
                    type="radio"
                    name="forum-report-reason"
                    value={entry.id}
                    checked={reason === entry.id}
                    onChange={() => setReason(entry.id)}
                  />
                  <span className="text-foreground">{entry.label}</span>
                </label>
              ))}
            </fieldset>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-muted-foreground">Anything the moderators should know? (optional)</span>
              <textarea
                id="forum-report-details"
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                maxLength={MAX_REPORT_DETAILS_LENGTH}
                rows={3}
                className="w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              />
            </label>
            {error ? (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="h-9 rounded-full px-4 text-sm font-medium text-muted-foreground hover:bg-accent">
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-9 rounded-full bg-destructive px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                {submitting ? "Sending…" : "Send report"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
