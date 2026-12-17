"use client";

/**
 * @fileoverview One forum thread: the channel list beside it (a drawer on
 * phones), the opening post, and its replies — threaded or flat — with a
 * reply box at the bottom.
 *
 * Replies are rows on the shared `comments` table keyed on the thread's id
 * (`resourceType: "thread"`), so one posted from the older comment UI and one
 * posted here are the same object; they are read through the forum's own
 * replies route (`/api/forums/:id/replies`) because that is what carries
 * reactions, edit stamps and the locked flag.
 *
 * The thread is fetched here rather than passed in: the same fetch-for-itself
 * reasoning as `debate-comments`' `CommentSection` — the thread id arrives from
 * the route, and reading it on the client keeps this page mountable by any
 * host that routes `/practice/forums/<id>`. Opening it marks it read.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, List, Loader2, Lock, Menu, MessagesSquare, Pin, X } from "lucide-react";

import { CommentAvatar } from "../../CommentAvatar";
import { toggleCommentLike } from "../../client";
import { cn } from "../../cn";
import { ForumChannelDrawer, ForumChannelSidebar } from "./ForumChannelSidebar";
import { ForumLikeButton } from "./ForumLikeButton";
import { ForumMarkdown } from "./ForumMarkdown";
import { ForumMarkdownEditor } from "./ForumMarkdownEditor";
import { ForumPostMenu, ForumReportDialog } from "./ForumPostMenu";
import { ForumReactionBar, applyReactionToggle } from "./ForumReactionBar";
import { ForumReplyList, type ForumReplyLayout } from "./ForumReplyList";
import {
  createForumReply,
  deleteForumReply,
  deleteForumThread,
  editForumReply,
  fetchForumReplies,
  fetchForumThread,
  markForumThreadRead,
  toggleForumReaction,
  updateForumThread,
} from "../client";
import { forumFeedHref, formatAbsoluteTime, formatRelativeTime, replyCountLabel } from "../format";
import { plainTextExcerpt } from "../text";
import {
  FORUM_CATEGORIES,
  MAX_THREAD_BODY_LENGTH,
  MAX_THREAD_TITLE_LENGTH,
  forumCategoryLabel,
  isForumCategoryId,
  isStaffOnlyCategory,
  type ForumAuthor,
  type ForumCategoryId,
  type ForumReactionEmoji,
  type ForumReactionTarget,
  type ForumReply,
  type ForumThreadDetail,
  type ForumThreadUpdate,
  type ForumViewer,
} from "../types";

export interface ForumThreadViewProps {
  threadId: string;
  /**
   * Whether the reader is signed in. The server's `viewer` is what the page
   * acts on once loaded; this only matters for a host that renders before it.
   */
  isAuthenticated?: boolean;
}

const LAYOUT_STORAGE_KEY = "debate-forum-reply-layout";

function readStoredLayout(): ForumReplyLayout {
  try {
    return window.localStorage.getItem(LAYOUT_STORAGE_KEY) === "flat" ? "flat" : "threaded";
  } catch {
    return "threaded";
  }
}

function confirmAction(message: string): boolean {
  return typeof window === "undefined" || typeof window.confirm !== "function" ? true : window.confirm(message);
}

type ThreadEditMode = null | "full" | "move";

export function ForumThreadView({ threadId, isAuthenticated = true }: ForumThreadViewProps) {
  const [thread, setThread] = useState<ForumThreadDetail | null>(null);
  const [replies, setReplies] = useState<ForumReply[]>([]);
  const [viewer, setViewer] = useState<ForumViewer | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [layout, setLayout] = useState<ForumReplyLayout>("threaded");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [report, setReport] = useState<{ targetType: ForumReactionTarget; targetId: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [replyDraft, setReplyDraft] = useState("");
  const [replyTo, setReplyTo] = useState<ForumReply | null>(null);
  const [posting, setPosting] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const replyBoxRef = useRef<HTMLTextAreaElement>(null);

  const [editMode, setEditMode] = useState<ThreadEditMode>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editCategory, setEditCategory] = useState<ForumCategoryId>("general");
  const [savingEdit, setSavingEdit] = useState(false);

  // The thread currently on screen, as far as the loader is concerned. A ref
  // rather than state because it is only ever read to decide whether to show a
  // spinner, and putting it in state would re-run the effect that writes it.
  const loadedId = useRef<string | null>(null);

  useEffect(() => {
    setLayout(readStoredLayout());
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (loadedId.current !== threadId) {
      setLoadState("loading");
      setReplyDraft("");
      setReplyTo(null);
      setEditMode(null);
    }

    Promise.all([fetchForumThread(threadId), fetchForumReplies(threadId)])
      .then(([loaded, replyPage]) => {
        if (cancelled) return;
        loadedId.current = loaded.id;
        setThread(loaded);
        setReplies(replyPage.replies);
        setTruncated(replyPage.truncated);
        const reader = replyPage.viewer ?? loaded.viewer ?? null;
        setViewer(reader);
        setLoadState("ready");
        if (reader) markForumThreadRead(loaded.id).catch(() => undefined);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : "Could not load that thread.");
        setLoadState("error");
      });

    return () => {
      // The route can change under a client-side navigation (the feed opens one
      // thread after another), and a reply that arrives after the move would
      // land on the thread just left.
      cancelled = true;
    };
  }, [threadId, retryToken]);

  // A link to `#reply-<id>` (a notification, a report) scrolls to and marks the reply.
  useEffect(() => {
    if (loadState !== "ready" || typeof window === "undefined") return;
    const match = /^#reply-(.+)$/.exec(window.location.hash);
    if (!match) return;
    const id = decodeURIComponent(match[1]);
    setHighlightId(id);
    document.getElementById(`reply-${id}`)?.scrollIntoView?.({ block: "center" });
    const timer = setTimeout(() => setHighlightId(null), 4000);
    return () => clearTimeout(timer);
  }, [loadState]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  const canModerate = viewer?.canModerate === true;
  const signedIn = viewer !== null || (loadState !== "ready" && isAuthenticated);
  const locked = thread?.locked === true;
  const canReply = viewer !== null && (!locked || canModerate);
  const isThreadAuthor = viewer !== null && thread !== null && viewer.id === thread.author.id;

  const mentionCandidates = useMemo<ForumAuthor[]>(() => {
    if (!thread) return [];
    const seen = new Map<string, ForumAuthor>();
    for (const author of [thread.author, ...replies.filter((reply) => !reply.deletedAt).map((reply) => reply.author)]) {
      if (author.id !== viewer?.id && !seen.has(author.id)) seen.set(author.id, author);
    }
    return [...seen.values()];
  }, [thread, replies, viewer]);

  const visibleReplyCount = replies.filter((reply) => !reply.deletedAt).length;

  const changeLayout = useCallback((next: ForumReplyLayout) => {
    setLayout(next);
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, next);
    } catch {
      // Storage can be unavailable (private mode); the choice just isn't remembered.
    }
  }, []);

  const copyLink = useCallback((hash: string) => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    void navigator.clipboard?.writeText(url).then(
      () => setNotice("Link copied"),
      () => setNotice("Could not copy the link"),
    );
  }, []);

  const replaceReply = useCallback((next: ForumReply) => {
    setReplies((current) => current.map((reply) => (reply.id === next.id ? next : reply)));
  }, []);

  async function runThreadUpdate(update: ForumThreadUpdate) {
    if (!thread) return;
    setActionError(null);
    try {
      const updated = await updateForumThread(thread.id, update);
      setThread((current) => (current ? { ...current, ...updated, reactions: updated.reactions ?? current.reactions } : updated));
      if (updated.viewer !== undefined) setViewer(updated.viewer);
    } catch (cause: unknown) {
      setActionError(cause instanceof Error ? cause.message : "Could not update the thread.");
      throw cause;
    }
  }

  function startEdit(mode: Exclude<ThreadEditMode, null>) {
    if (!thread) return;
    setEditTitle(thread.title);
    setEditBody(thread.body);
    setEditCategory(thread.category);
    setEditMode(mode);
  }

  async function saveEdit() {
    if (!thread || savingEdit) return;
    const update: ForumThreadUpdate = {};
    if (editMode === "full") {
      if (!editTitle.trim() || !editBody.trim()) return;
      if (editTitle.trim() !== thread.title) update.title = editTitle.trim();
      if (editBody.trim() !== thread.body) update.body = editBody.trim();
    }
    if (editCategory !== thread.category) update.category = editCategory;
    if (Object.keys(update).length === 0) {
      setEditMode(null);
      return;
    }
    setSavingEdit(true);
    try {
      await runThreadUpdate(update);
      setEditMode(null);
    } catch {
      // `runThreadUpdate` shows the error; the form stays open with the text.
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteThread() {
    if (!thread || !confirmAction("Delete this thread and its replies? This can't be undone.")) return;
    setActionError(null);
    try {
      await deleteForumThread(thread.id);
      window.location.assign(forumFeedHref(thread.category));
    } catch (cause: unknown) {
      setActionError(cause instanceof Error ? cause.message : "Could not delete the thread.");
    }
  }

  async function handleThreadReaction(emoji: ForumReactionEmoji) {
    if (!thread) return;
    const previous = thread.reactions ?? [];
    setThread({ ...thread, reactions: applyReactionToggle(previous, emoji) });
    try {
      const result = await toggleForumReaction({ targetType: "thread", targetId: thread.id, emoji });
      setThread((current) => (current ? { ...current, reactions: result.reactions } : current));
    } catch (cause: unknown) {
      setThread((current) => (current ? { ...current, reactions: previous } : current));
      setActionError(cause instanceof Error ? cause.message : "Could not update your reaction.");
    }
  }

  async function handleReplyReaction(reply: ForumReply, emoji: ForumReactionEmoji) {
    replaceReply({ ...reply, reactions: applyReactionToggle(reply.reactions, emoji) });
    try {
      const result = await toggleForumReaction({ targetType: "reply", targetId: reply.id, emoji });
      setReplies((current) => current.map((entry) => (entry.id === reply.id ? { ...entry, reactions: result.reactions } : entry)));
    } catch (cause: unknown) {
      setReplies((current) => current.map((entry) => (entry.id === reply.id ? { ...entry, reactions: reply.reactions } : entry)));
      setActionError(cause instanceof Error ? cause.message : "Could not update your reaction.");
    }
  }

  async function handleReplyLike(reply: ForumReply) {
    const liked = !reply.viewerHasLiked;
    replaceReply({ ...reply, viewerHasLiked: liked, likeCount: Math.max(0, reply.likeCount + (liked ? 1 : -1)) });
    try {
      const settled = await toggleCommentLike(reply.id);
      setReplies((current) =>
        current.map((entry) => (entry.id === reply.id ? { ...entry, viewerHasLiked: settled.liked, likeCount: settled.likeCount } : entry)),
      );
    } catch (cause: unknown) {
      setReplies((current) => current.map((entry) => (entry.id === reply.id ? { ...entry, viewerHasLiked: reply.viewerHasLiked, likeCount: reply.likeCount } : entry)));
      setActionError(cause instanceof Error ? cause.message : "Could not update your like.");
    }
  }

  async function handleDeleteReply(reply: ForumReply) {
    if (!thread || !confirmAction("Delete this reply?")) return;
    setActionError(null);
    try {
      await deleteForumReply(thread.id, reply.id);
      replaceReply({ ...reply, body: "", deletedAt: Math.floor(Date.now() / 1000) });
      setThread((current) => (current ? { ...current, replyCount: Math.max(0, current.replyCount - 1) } : current));
    } catch (cause: unknown) {
      setActionError(cause instanceof Error ? cause.message : "Could not delete the reply.");
    }
  }

  async function handleSaveReplyEdit(reply: ForumReply, body: string) {
    if (!thread) return;
    const updated = await editForumReply(thread.id, reply.id, body);
    replaceReply(updated);
  }

  function startReplyTo(reply: ForumReply) {
    setReplyTo(reply);
    replyBoxRef.current?.focus();
    replyBoxRef.current?.scrollIntoView?.({ block: "center" });
  }

  async function submitReply() {
    if (!thread || posting || !replyDraft.trim()) return;
    setPosting(true);
    setReplyError(null);
    try {
      const created = await createForumReply(thread.id, { body: replyDraft, parentId: replyTo?.id ?? null });
      setReplies((current) => [...current, created]);
      setThread((current) =>
        current ? { ...current, replyCount: current.replyCount + 1, lastActivityAt: created.createdAt } : current,
      );
      setReplyDraft("");
      setReplyTo(null);
      setHighlightId(created.id);
      requestAnimationFrame(() => document.getElementById(`reply-${created.id}`)?.scrollIntoView?.({ block: "nearest" }));
    } catch (cause: unknown) {
      setReplyError(cause instanceof Error ? cause.message : "Could not post your reply.");
    } finally {
      setPosting(false);
    }
  }

  const sidebar = (
    <ForumChannelSidebar
      category={thread?.category ?? null}
      canModerate={canModerate}
      onOpenReports={() => window.location.assign("/news?section=forums&view=reports")}
    />
  );

  let content: ReactNode;
  if (loadState === "loading") {
    content = (
      <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Loading thread…
      </div>
    );
  } else if (loadState === "error" || !thread) {
    content = (
      <div className="rounded-lg border border-border px-4 py-6 text-sm text-muted-foreground">
        <p role="alert" className="text-destructive">
          {error ?? "That thread no longer exists."}
        </p>
        <div className="mt-3 flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setRetryToken((token) => token + 1);
            }}
            className="font-medium text-primary underline"
          >
            Try again
          </button>
          <Link href={forumFeedHref(null)} className="text-muted-foreground underline">
            Back to Forums
          </Link>
        </div>
      </div>
    );
  } else {
    const editCategories = FORUM_CATEGORIES.filter((entry) => canModerate || !isStaffOnlyCategory(entry.id) || entry.id === thread.category);
    content = (
      <>
        <article className="rounded-lg border border-border bg-card p-4 text-card-foreground" aria-labelledby="forum-thread-heading">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                {thread.category ? (
                  <a
                    href={forumFeedHref(thread.category)}
                    className="inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-foreground hover:bg-accent"
                  >
                    {forumCategoryLabel(thread.category)}
                  </a>
                ) : null}
                {thread.pinned ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    <Pin className="h-3 w-3" aria-hidden="true" />
                    Pinned
                  </span>
                ) : null}
                {locked ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Locked
                  </span>
                ) : null}
              </div>
              {editMode === "full" ? null : (
                <h1 id="forum-thread-heading" className="text-lg font-semibold leading-tight text-foreground sm:text-xl">
                  {thread.title}
                </h1>
              )}
            </div>
            <ForumPostMenu
              targetLabel="thread"
              isAuthor={isThreadAuthor}
              canModerate={canModerate}
              signedIn={viewer !== null}
              pinned={thread.pinned}
              locked={locked}
              onEdit={!locked || canModerate ? () => startEdit("full") : undefined}
              onDelete={() => void handleDeleteThread()}
              onReport={() => setReport({ targetType: "thread", targetId: thread.id })}
              onTogglePin={() => void runThreadUpdate({ pinned: !thread.pinned }).catch(() => undefined)}
              onToggleLock={() => void runThreadUpdate({ locked: !locked }).catch(() => undefined)}
              onCopyLink={() => copyLink("")}
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            <CommentAvatar name={thread.author.name} imageUrl={thread.author.imageUrl} seed={thread.author.id} className="h-5 w-5 text-[9px]" />
            <span className="font-medium text-foreground">{thread.author.name}</span>
            <span aria-hidden="true">&middot;</span>
            <time dateTime={new Date(thread.createdAt * 1000).toISOString()} title={formatAbsoluteTime(thread.createdAt)}>
              {formatRelativeTime(thread.createdAt)}
            </time>
            {thread.editedAt ? <span title={formatAbsoluteTime(thread.editedAt)}>(edited)</span> : null}
            <span aria-hidden="true">&middot;</span>
            <span>{replyCountLabel(thread.replyCount)}</span>
          </div>

          {editMode ? (
            <div className="mt-3 flex flex-col gap-2">
              {editMode === "full" ? (
                <>
                  <input
                    aria-label="Thread title"
                    value={editTitle}
                    onChange={(event) => setEditTitle(event.target.value)}
                    maxLength={MAX_THREAD_TITLE_LENGTH}
                    className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  />
                  <ForumMarkdownEditor
                    label="Opening post"
                    value={editBody}
                    onChange={setEditBody}
                    maxLength={MAX_THREAD_BODY_LENGTH}
                    rows={6}
                    mentionCandidates={mentionCandidates}
                    onSubmitShortcut={() => void saveEdit()}
                  />
                </>
              ) : null}
              <div className="flex flex-wrap items-center justify-end gap-2">
                <label className="mr-auto flex items-center gap-2 text-xs text-muted-foreground">
                  <span>Channel</span>
                  <select
                    value={editCategory}
                    onChange={(event) => {
                      if (isForumCategoryId(event.target.value)) setEditCategory(event.target.value);
                    }}
                    className="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground outline-none"
                  >
                    {editCategories.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => setEditMode(null)}
                  className="h-8 rounded-full px-3 text-xs font-medium text-muted-foreground hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void saveEdit()}
                  disabled={savingEdit || (editMode === "full" && (!editTitle.trim() || !editBody.trim()))}
                  className="h-8 rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {savingEdit ? "Saving…" : "Save"}
                </button>
              </div>
            </div>
          ) : (
            <ForumMarkdown body={thread.body} className="mt-3" />
          )}

          <div className="mt-3 -ml-2.5 flex flex-wrap items-center gap-1">
            <ForumLikeButton
              threadId={thread.id}
              likeCount={thread.likeCount ?? 0}
              viewerHasLiked={thread.viewerHasLiked ?? false}
              canLike={signedIn}
            />
            <ForumReactionBar
              reactions={thread.reactions ?? []}
              canReact={viewer !== null}
              onToggle={(emoji) => void handleThreadReaction(emoji)}
            />
            {canModerate && !isThreadAuthor && !editMode ? (
              <button
                type="button"
                onClick={() => startEdit("move")}
                className="ml-auto h-7 rounded-full px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                Move channel
              </button>
            ) : null}
          </div>
        </article>

        {actionError ? (
          <p role="alert" className="text-sm text-destructive">
            {actionError}
          </p>
        ) : null}

        {locked ? (
          <p className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            {canModerate
              ? "This thread is locked. Members can't reply; you can, as a moderator."
              : "This thread is locked. New replies are closed."}
          </p>
        ) : null}

        <section aria-label="Replies" className="flex flex-col gap-2">
          <div className="flex items-center gap-2 border-b border-border pb-2">
            <h2 className="text-sm font-semibold text-foreground">
              {visibleReplyCount === 0 ? "Replies" : `${visibleReplyCount} ${visibleReplyCount === 1 ? "reply" : "replies"}`}
            </h2>
            {visibleReplyCount > 1 ? (
              <div role="group" aria-label="Reply layout" className="ml-auto flex items-center gap-0.5 rounded-lg bg-muted/60 p-0.5 text-xs">
                {(
                  [
                    { id: "threaded", label: "Threaded", icon: MessagesSquare },
                    { id: "flat", label: "Flat", icon: List },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={layout === option.id}
                    onClick={() => changeLayout(option.id)}
                    className={cn(
                      "inline-flex h-7 items-center gap-1 rounded-md px-2 font-medium transition-colors",
                      layout === option.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <option.icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {option.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {truncated ? (
            <p className="text-xs text-muted-foreground">Showing the most recent replies; older ones are not loaded.</p>
          ) : null}

          {visibleReplyCount === 0 && replies.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {canReply ? "No replies yet. Be the first to weigh in." : "No replies yet."}
            </p>
          ) : (
            <ForumReplyList
              replies={replies}
              layout={layout}
              viewer={viewer}
              threadAuthorId={thread.author.id}
              locked={locked}
              mentionCandidates={mentionCandidates}
              highlightId={highlightId}
              onReply={startReplyTo}
              onSaveEdit={handleSaveReplyEdit}
              onDelete={(reply) => void handleDeleteReply(reply)}
              onToggleLike={(reply) => void handleReplyLike(reply)}
              onReact={(reply, emoji) => void handleReplyReaction(reply, emoji)}
              onReport={(reply) => setReport({ targetType: "reply", targetId: reply.id })}
              onCopyLink={(reply) => copyLink(`#reply-${reply.id}`)}
            />
          )}
        </section>

        {canReply ? (
          <section aria-label="Write a reply" className="z-10 -mx-1 flex flex-col gap-2 bg-background/95 px-1 pb-2 pt-1 backdrop-blur md:sticky md:bottom-0">
            {replyTo ? (
              <div className="flex items-center gap-2 rounded-md bg-muted/60 px-3 py-1.5 text-xs text-muted-foreground">
                <span className="min-w-0 flex-1 truncate">
                  Replying to <span className="font-semibold text-foreground">{replyTo.author.name}</span>
                  {": "}
                  {plainTextExcerpt(replyTo.body, 80)}
                </span>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  aria-label="Cancel replying to this reply"
                  className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-accent hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : null}
            <ForumMarkdownEditor
              id="forum-reply-body"
              label="Reply"
              value={replyDraft}
              onChange={setReplyDraft}
              maxLength={MAX_THREAD_BODY_LENGTH}
              rows={3}
              placeholder={replyTo ? `Reply to ${replyTo.author.name}…` : "Write a reply… (@ to mention, Ctrl+Enter to send)"}
              disabled={posting}
              mentionCandidates={mentionCandidates}
              onSubmitShortcut={() => void submitReply()}
              textareaRef={replyBoxRef}
            />
            {replyError ? (
              <p role="alert" className="text-sm text-destructive">
                {replyError}
              </p>
            ) : null}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void submitReply()}
                disabled={posting || !replyDraft.trim()}
                className="h-9 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {posting ? "Posting…" : "Post reply"}
              </button>
            </div>
          </section>
        ) : viewer === null ? (
          <p className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            <a href="/login" className="font-medium text-primary hover:underline">
              Sign in
            </a>{" "}
            to reply and react.
          </p>
        ) : null}
      </>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl gap-6">
      <aside className="hidden w-56 shrink-0 md:block lg:w-60" aria-label="Channels">
        <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pb-6 pr-1">{sidebar}</div>
      </aside>
      <ForumChannelDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        {sidebar}
      </ForumChannelDrawer>

      <div className="flex min-w-0 max-w-3xl flex-1 flex-col gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open channels"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground md:hidden"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>
          {thread ? (
            <Link
              href={forumFeedHref(thread.category ?? null)}
              className="inline-flex h-9 w-fit items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-accent"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>
                Back{" "}
                <span className="hidden text-muted-foreground sm:inline">
                  to {thread.category ? forumCategoryLabel(thread.category) : "Forums"}
                </span>
              </span>
            </Link>
          ) : null}
          {notice ? (
            <span role="status" className="ml-auto text-xs text-muted-foreground">
              {notice}
            </span>
          ) : null}
        </div>
        {content}
      </div>

      {report ? (
        <ForumReportDialog targetType={report.targetType} targetId={report.targetId} onClose={() => setReport(null)} />
      ) : null}
    </div>
  );
}
