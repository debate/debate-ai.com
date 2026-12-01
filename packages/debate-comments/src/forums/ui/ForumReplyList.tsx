"use client";

/**
 * @fileoverview A thread's replies, either threaded (each reply under the one
 * it answers) or flat (one chronological channel, each answer quoting who it
 * replies to) — the reader picks, and the page remembers.
 *
 * Every row is a {@link ForumReplyItem}: author, time (a permalink to
 * `#reply-<id>`), markdown body, like, reactions, Reply, and the post menu.
 * All changes go through the callbacks; the thread page owns the list.
 *
 * @module debate-comments/forums/ui/ForumReplyList
 */

import { useState } from "react";
import { Heart, Reply as ReplyIcon } from "lucide-react";

import { CommentAvatar } from "../../CommentAvatar";
import { cn } from "../../cn";
import { formatAbsoluteTime, formatRelativeTime } from "../format";
import { plainTextExcerpt } from "../text";
import { MAX_THREAD_BODY_LENGTH, type ForumAuthor, type ForumReactionEmoji, type ForumReply, type ForumViewer } from "../types";
import { ForumMarkdown } from "./ForumMarkdown";
import { ForumMarkdownEditor } from "./ForumMarkdownEditor";
import { ForumPostMenu } from "./ForumPostMenu";
import { ForumReactionBar } from "./ForumReactionBar";

export type ForumReplyLayout = "threaded" | "flat";

/** Indentation stops growing past this depth, so deep chains stay readable on a phone. */
const MAX_VISUAL_DEPTH = 4;

export interface ForumReplyNode {
  reply: ForumReply;
  children: ForumReplyNode[];
}

/**
 * The replies as a forest, oldest first at every level. A reply whose parent
 * is missing (not sent, or never existed) is shown at the top level rather
 * than dropped. Deleted replies are kept only while something answers them.
 */
export function buildReplyTree(replies: readonly ForumReply[]): ForumReplyNode[] {
  const nodes = new Map<string, ForumReplyNode>();
  for (const reply of replies) nodes.set(reply.id, { reply, children: [] });
  const roots: ForumReplyNode[] = [];
  for (const reply of replies) {
    const node = nodes.get(reply.id)!;
    const parent = reply.parentId ? nodes.get(reply.parentId) : undefined;
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }
  const prune = (list: ForumReplyNode[]): ForumReplyNode[] =>
    list
      .map((node) => ({ ...node, children: prune(node.children) }))
      .filter((node) => !node.reply.deletedAt || node.children.length > 0);
  return prune(roots);
}

export interface ForumReplyCallbacks {
  onReply: (reply: ForumReply) => void;
  onSaveEdit: (reply: ForumReply, body: string) => Promise<void>;
  onDelete: (reply: ForumReply) => void;
  onToggleLike: (reply: ForumReply) => void;
  onReact: (reply: ForumReply, emoji: ForumReactionEmoji) => void;
  onReport: (reply: ForumReply) => void;
  onCopyLink: (reply: ForumReply) => void;
}

export interface ForumReplyListProps extends ForumReplyCallbacks {
  replies: readonly ForumReply[];
  layout: ForumReplyLayout;
  viewer: ForumViewer | null;
  /** The thread's author, marked "OP" on their replies. */
  threadAuthorId: string;
  /** Members may not reply or edit on a locked thread; moderators may. */
  locked: boolean;
  mentionCandidates?: readonly ForumAuthor[];
  /** The reply the URL points at, briefly highlighted. */
  highlightId?: string | null;
}

export function ForumReplyList({ replies, layout, ...rest }: ForumReplyListProps) {
  const byId = new Map(replies.map((reply) => [reply.id, reply]));

  if (layout === "flat") {
    return (
      <ol className="flex flex-col">
        {replies
          .filter((reply) => !reply.deletedAt)
          .map((reply) => (
            <li key={reply.id}>
              <ForumReplyItem reply={reply} parent={reply.parentId ? byId.get(reply.parentId) ?? null : null} {...rest} />
            </li>
          ))}
      </ol>
    );
  }

  const renderNodes = (nodes: ForumReplyNode[], depth: number) => (
    <ol className={cn("flex flex-col", depth > 0 && depth <= MAX_VISUAL_DEPTH && "ml-3 border-l border-border pl-2 sm:ml-5 sm:pl-3")}>
      {nodes.map((node) => (
        <li key={node.reply.id}>
          <ForumReplyItem reply={node.reply} parent={null} {...rest} />
          {node.children.length > 0 ? renderNodes(node.children, depth + 1) : null}
        </li>
      ))}
    </ol>
  );
  return renderNodes(buildReplyTree(replies), 0);
}

interface ForumReplyItemProps extends Omit<ForumReplyListProps, "replies" | "layout"> {
  reply: ForumReply;
  /** In the flat layout, the reply this one answers, quoted above it. */
  parent: ForumReply | null;
}

function ForumReplyItem({
  reply,
  parent,
  viewer,
  threadAuthorId,
  locked,
  mentionCandidates,
  highlightId,
  onReply,
  onSaveEdit,
  onDelete,
  onToggleLike,
  onReact,
  onReport,
  onCopyLink,
}: ForumReplyItemProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(reply.body);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canModerate = viewer?.canModerate === true;
  const isAuthor = viewer?.id === reply.author.id;
  const canWrite = viewer !== null && (!locked || canModerate);
  const deleted = reply.deletedAt !== null;

  async function save() {
    if (!draft.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSaveEdit(reply, draft);
      setEditing(false);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not save your edit.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <article
      id={`reply-${reply.id}`}
      aria-label={`Reply from ${reply.author.name}`}
      className={cn(
        "group/reply flex scroll-mt-24 gap-2.5 rounded-md px-2 py-2 transition-colors hover:bg-muted/40",
        highlightId === reply.id && "bg-primary/10 ring-1 ring-primary/40",
      )}
    >
      <CommentAvatar name={reply.author.name} imageUrl={reply.author.imageUrl} seed={reply.author.id} className="mt-0.5 h-8 w-8 shrink-0" />
      <div className="min-w-0 flex-1">
        {parent ? (
          <a
            href={`#reply-${parent.id}`}
            className="mb-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ReplyIcon className="h-3 w-3 shrink-0 -scale-x-100" aria-hidden="true" />
            <span className="font-medium">{parent.author.name}</span>
            <span className="truncate">{parent.deletedAt ? "deleted reply" : plainTextExcerpt(parent.body, 80)}</span>
          </a>
        ) : null}

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          <span className="text-sm font-semibold text-foreground">{deleted ? "Deleted" : reply.author.name}</span>
          {!deleted && reply.author.id === threadAuthorId ? (
            <span className="rounded bg-primary/15 px-1 py-px text-[10px] font-semibold uppercase text-primary">OP</span>
          ) : null}
          <a href={`#reply-${reply.id}`} className="hover:underline">
            <time dateTime={new Date(reply.createdAt * 1000).toISOString()} title={formatAbsoluteTime(reply.createdAt)}>
              {formatRelativeTime(reply.createdAt)}
            </time>
          </a>
          {reply.editedAt && !deleted ? <span title={formatAbsoluteTime(reply.editedAt)}>(edited)</span> : null}
          <ForumPostMenu
            targetLabel="reply"
            className="ml-auto opacity-100 sm:opacity-0 sm:group-hover/reply:opacity-100 sm:focus-within:opacity-100"
            isAuthor={isAuthor}
            canModerate={canModerate}
            signedIn={viewer !== null}
            deleted={deleted}
            onEdit={canWrite ? () => { setDraft(reply.body); setEditing(true); } : undefined}
            onDelete={() => onDelete(reply)}
            onReport={() => onReport(reply)}
            onCopyLink={() => onCopyLink(reply)}
          />
        </div>

        {deleted ? (
          <p className="mt-0.5 text-sm italic text-muted-foreground">This reply was deleted.</p>
        ) : editing ? (
          <div className="mt-1 flex flex-col gap-2">
            <ForumMarkdownEditor
              label="Edit reply"
              value={draft}
              onChange={setDraft}
              maxLength={MAX_THREAD_BODY_LENGTH}
              mentionCandidates={mentionCandidates}
              onSubmitShortcut={() => void save()}
              autoFocus
            />
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="h-8 rounded-full px-3 text-xs font-medium text-muted-foreground hover:bg-accent"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving || !draft.trim()}
                className="h-8 rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        ) : (
          <ForumMarkdown body={reply.body} className="mt-0.5" />
        )}

        {!deleted && !editing ? (
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleLike(reply)}
              disabled={viewer === null}
              aria-pressed={reply.viewerHasLiked}
              aria-label={reply.viewerHasLiked ? "Unlike reply" : "Like reply"}
              className={cn(
                "inline-flex h-7 items-center gap-1 rounded-full px-2 text-xs text-muted-foreground transition-colors enabled:hover:bg-muted disabled:cursor-default",
                reply.viewerHasLiked && "text-rose-500",
              )}
            >
              <Heart className={cn("h-3.5 w-3.5", reply.viewerHasLiked && "fill-current")} aria-hidden="true" />
              <span className="tabular-nums">{reply.likeCount}</span>
            </button>
            {canWrite ? (
              <button
                type="button"
                onClick={() => onReply(reply)}
                className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <ReplyIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Reply
              </button>
            ) : null}
            <ForumReactionBar reactions={reply.reactions} canReact={viewer !== null} onToggle={(emoji) => onReact(reply, emoji)} />
          </div>
        ) : null}
      </div>
    </article>
  );
}
