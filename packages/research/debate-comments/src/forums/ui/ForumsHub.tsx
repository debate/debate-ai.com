"use client";

/**
 * @fileoverview The Forums tab of `/news`, laid out like a community chat
 * app: the channel list on the left (a drawer on phones), and the selected
 * channel's threads on the right — pinned ones first, then the feed in the
 * chosen order, with search, a "New thread" composer, unread markers, and
 * for moderators the report queue.
 *
 * ## Why it fetches for itself
 *
 * Same answer as `debate-comments`' `CommentSection`: the routes that would
 * otherwise own the read are three directories away in the app, and the read is
 * per-visitor anyway — the server sends the viewer with the feed, which is what
 * decides between the composer and a sign-in prompt, and it is one request
 * instead of two.
 *
 * ## Why the feed pages by cursor
 *
 * "Load more" resumes from the response's `nextCursor` rather than asking for
 * page two. The feed is ordered by when a thread was last posted to, and a
 * reply landing between two requests pushes a row up — so a page number would
 * show that row twice. The cursor names the last row of this page and the next
 * read starts strictly after it (see `lib/forums/queries.ts`).
 *
 * ## State in the URL
 *
 * Channel, order, search and the report queue live in the query string
 * (`?category=policy&sort=top&q=kritik&view=reports`, beside the
 * `section=forums` the News page already uses), read once on mount
 * and rewritten with `history.replaceState` on change — so a channel's
 * listing is a link that can be shared, without this package reaching for a
 * router. Changing any of them starts the feed over from the top, because a
 * cursor is only meaningful in the order, channel and search it was minted for.
 *
 * @module debate-comments/forums/ui/ForumsHub
 */

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CheckCheck, Flame, Loader2, Menu, MessagesSquare, Pin, Plus, Search, X } from "lucide-react";

import { cn } from "../../cn";
import { FORUM_SORT_OPTIONS } from "./ForumCategoryNav";
import { ForumChannelDrawer, ForumChannelGlyph, ForumChannelSidebar } from "./ForumChannelSidebar";
import { ForumNewsFeed } from "./ForumNewsFeed";
import { ForumReportsPanel } from "./ForumReportsPanel";
import { ForumThreadRow } from "./ForumThreadRow";
import { NewThreadForm } from "./NewThreadForm";
import { createForumThread, fetchForumThreads, markForumChannelRead } from "../client";
import type { NewsAreaSection } from "../format";
import {
  DEFAULT_FEED_LIMIT,
  DEFAULT_FORUM_SORT,
  MAX_FORUM_SEARCH_LENGTH,
  forumCategoryConfig,
  isForumCategoryId,
  isForumSort,
  isStaffOnlyCategory,
  type ForumCategoryId,
  type ForumSort,
  type ForumThreadSummary,
  type ForumViewer,
} from "../types";

type LoadState = "loading" | "ready" | "error";
type HubView = "feed" | "news" | "reports";
type UnreadCounts = Partial<Record<ForumCategoryId, number>>;

export interface ForumsHubProps {
  /** Whether the visitor is signed in, which picks the composer or a sign-in prompt. */
  isAuthenticated: boolean;
  /** The channel to open on when the URL names none. */
  initialCategory?: ForumCategoryId | null;
  /** The order to open on when the URL names none. */
  initialSort?: ForumSort;
  /**
   * Switch News / Newsfeed / Forums in place when this hub is mounted under
   * `/news`. Without it, those sidebar items are plain links.
   */
  onSelectSection?: (section: NewsAreaSection) => void;
}

interface FeedParams {
  category?: ForumCategoryId | null;
  sort?: ForumSort;
  q?: string;
  view?: HubView;
}

/** The channel, order, search and view the URL asks for; `undefined` for each it does not name. */
function readFeedParams(): FeedParams {
  if (typeof window === "undefined") return {};
  const params = new URLSearchParams(window.location.search);
  const category = params.get("category");
  const sort = params.get("sort");
  const q = params.get("q");
  const rawView = params.get("view");
  return {
    category: category === "all" ? null : isForumCategoryId(category) ? category : undefined,
    sort: isForumSort(sort) ? sort : undefined,
    q: q ? q.slice(0, MAX_FORUM_SEARCH_LENGTH) : undefined,
    view: rawView === "reports" ? "reports" : rawView === "news" ? "news" : undefined,
  };
}

/** Rewrites the query string to match the feed, keeping every other param. */
function writeFeedParams(category: ForumCategoryId | null, sort: ForumSort, q: string, view: HubView) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  const set = (key: string, value: string | null) => {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  };
  if (view === "news") {
    set("category", null);
    set("sort", null);
    set("view", "news");
  } else {
    set("category", category);
    set("sort", sort !== DEFAULT_FORUM_SORT ? sort : null);
    set("q", q || null);
    set("view", view === "reports" ? "reports" : null);
    set("topic", null);
    set("storySort", null);
  }
  window.history.replaceState(window.history.state, "", url.toString());
}

/** The same counts, with `category` (or every channel, for `null`) cleared. */
function clearUnread(counts: UnreadCounts, category: ForumCategoryId | null): UnreadCounts {
  if (category === null) return {};
  const next = { ...counts };
  delete next[category];
  return next;
}

export function ForumsHub({
  isAuthenticated,
  initialCategory = null,
  initialSort = DEFAULT_FORUM_SORT,
  onSelectSection,
}: ForumsHubProps) {
  const [category, setCategory] = useState<ForumCategoryId | null>(initialCategory);
  const [sort, setSort] = useState<ForumSort>(initialSort);
  const [q, setQ] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [view, setView] = useState<HubView>("feed");
  // Whether the URL has been read yet. The first fetch waits for it, so a
  // channel link does not flash the whole forum before narrowing.
  const [paramsRead, setParamsRead] = useState(false);
  const [threads, setThreads] = useState<ForumThreadSummary[]>([]);
  const [pinned, setPinned] = useState<ForumThreadSummary[]>([]);
  const [unreadByCategory, setUnreadByCategory] = useState<UnreadCounts>({});
  const [viewer, setViewer] = useState<ForumViewer | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [composing, setComposing] = useState(false);
  const [composingStory, setComposingStory] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const fromUrl = readFeedParams();
    if (fromUrl.category !== undefined) setCategory(fromUrl.category);
    if (fromUrl.sort !== undefined) setSort(fromUrl.sort);
    if (fromUrl.q !== undefined) {
      setQ(fromUrl.q);
      setSearchDraft(fromUrl.q);
    }
    if (fromUrl.view !== undefined) setView(fromUrl.view);
    setParamsRead(true);
  }, []);

  useEffect(() => {
    if (!paramsRead || view === "news") return;
    let cancelled = false;

    setLoadState("loading");
    setThreads([]);
    setPinned([]);
    setNextCursor(null);
    fetchForumThreads({ limit: DEFAULT_FEED_LIMIT, category, sort, ...(q ? { q } : {}) })
      .then((feed) => {
        if (cancelled) return;
        setThreads(feed.threads);
        setPinned(feed.pinned ?? []);
        setUnreadByCategory(feed.unreadByCategory ?? {});
        setViewer(feed.viewer);
        setNextCursor(feed.nextCursor);
        setLoadState("ready");
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : "Could not load the forum.");
        setLoadState("error");
      });

    return () => {
      cancelled = true;
    };
  }, [retryToken, category, sort, q, paramsRead, view]);

  // Search as the reader types, once they pause; Enter applies it at once.
  useEffect(() => {
    if (!paramsRead || view === "news") return;
    const trimmed = searchDraft.trim();
    if (trimmed === q) return;
    const timer = setTimeout(() => {
      setQ(trimmed);
      writeFeedParams(category, sort, trimmed, view);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchDraft, q, category, sort, view, paramsRead]);

  const canModerate = viewer?.canModerate === true;

  const handleCategoryChange = useCallback(
    (next: ForumCategoryId | null) => {
      setError(null);
      setCategory(next);
      setView("feed");
      setDrawerOpen(false);
      setComposing(false);
      writeFeedParams(next, sort, q, "feed");
    },
    [sort, q],
  );

  const handleSortChange = useCallback(
    (next: ForumSort) => {
      setError(null);
      setSort(next);
      writeFeedParams(category, next, q, view);
    },
    [category, q, view],
  );

  const handleSearchSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmed = searchDraft.trim();
      setError(null);
      setQ(trimmed);
      writeFeedParams(category, sort, trimmed, view);
    },
    [searchDraft, category, sort, view],
  );

  const clearSearch = useCallback(() => {
    setSearchDraft("");
    setQ("");
    writeFeedParams(category, sort, "", view);
  }, [category, sort, view]);

  const openReports = useCallback(() => {
    setView("reports");
    setDrawerOpen(false);
    setComposing(false);
    setComposingStory(false);
    writeFeedParams(category, sort, q, "reports");
  }, [category, sort, q]);

  const openNewsFeed = useCallback(() => {
    setError(null);
    setView("news");
    setDrawerOpen(false);
    setComposing(false);
    writeFeedParams(category, sort, q, "news");
  }, [category, sort, q]);

  const openThreads = useCallback(() => {
    setError(null);
    setView("feed");
    setDrawerOpen(false);
    setComposingStory(false);
    writeFeedParams(category, sort, q, "feed");
  }, [category, sort, q]);

  const handleCreate = useCallback(
    async (thread: { title: string; body: string; category: ForumCategoryId }) => {
      const created = await createForumThread(thread);
      // Shown at the top only where it belongs: a thread filed under another
      // channel would otherwise appear in a listing it is not part of.
      if (category === null || created.category === category) {
        setThreads((current) => [created, ...current]);
      }
      setError(null);
      setComposing(false);
    },
    [category],
  );

  const handleLikeChange = useCallback((threadId: string, liked: boolean, likeCount: number) => {
    const update = (list: ForumThreadSummary[]) =>
      list.map((thread) => (thread.id === threadId ? { ...thread, viewerHasLiked: liked, likeCount } : thread));
    setThreads(update);
    setPinned(update);
  }, []);

  const handleMarkRead = useCallback(async (target: ForumCategoryId | null) => {
    const markRead = (list: ForumThreadSummary[]) =>
      list.map((thread) => (target === null || thread.category === target ? { ...thread, unread: false } : thread));
    setThreads(markRead);
    setPinned(markRead);
    setUnreadByCategory((counts) => clearUnread(counts, target));
    try {
      const result = await markForumChannelRead(target);
      if (result?.unreadByCategory) setUnreadByCategory(result.unreadByCategory);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not mark the channel read.");
    }
  }, []);

  const handleLoadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;

    setLoadingMore(true);
    setError(null);
    try {
      const page = await fetchForumThreads({
        limit: DEFAULT_FEED_LIMIT,
        cursor: nextCursor,
        category,
        sort,
        ...(q ? { q } : {}),
      });
      // Appended rather than replaced: the cursor walks strictly forward, and
      // re-sorting the whole list here would be the one thing that could put a
      // row back where the reader has already been.
      setThreads((current) => [...current, ...page.threads]);
      setNextCursor(page.nextCursor);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not load more threads.");
    } finally {
      setLoadingMore(false);
    }
  }, [nextCursor, loadingMore, category, sort, q]);

  const activeCategory = forumCategoryConfig(category) ?? null;
  const channelUnread = category ? unreadByCategory[category] ?? 0 : 0;
  const canPostHere = !category || !isStaffOnlyCategory(category) || canModerate;
  const showReports = view === "reports" && canModerate;
  const showNews = view === "news";

  const sidebar = (
    <ForumChannelSidebar
      activeSection="forums"
      onSelectSection={onSelectSection}
      category={category}
      unreadByCategory={unreadByCategory}
      onSelect={handleCategoryChange}
      newsFeedActive={showNews}
      onOpenNewsFeed={openNewsFeed}
      canModerate={canModerate}
      reportsActive={showReports}
      onOpenReports={openReports}
      onMarkAllRead={viewer ? () => void handleMarkRead(null) : undefined}
    />
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl gap-6">
      <aside className="hidden w-56 shrink-0 md:block lg:w-60" aria-label="Channels">
        <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pb-6 pr-1">{sidebar}</div>
      </aside>

      <ForumChannelDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        {sidebar}
      </ForumChannelDrawer>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <header className="flex flex-wrap items-start gap-3 border-b border-border pb-3">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open channels"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground md:hidden"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-2 text-lg font-semibold leading-9 text-foreground">
              {showReports ? (
                "Moderation"
              ) : showNews ? (
                <>
                  <Flame className="h-5 w-5 text-primary" aria-hidden="true" />
                  <span>News feed</span>
                </>
              ) : activeCategory ? (
                <>
                  <ForumChannelGlyph icon={activeCategory.icon} className="h-5 w-5 text-muted-foreground" />
                  <span className="truncate">{activeCategory.label}</span>
                </>
              ) : (
                <>
                  <MessagesSquare className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                  <span>All channels</span>
                </>
              )}
            </h2>
            {!showReports ? (
              <p className="text-sm text-muted-foreground">
                {showNews
                  ? "Browse debate stories from the community and vote on your favorites."
                  : activeCategory
                    ? activeCategory.description
                    : "Every conversation across the debate community."}
              </p>
            ) : null}
          </div>

          {!showReports ? (
            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Forums view"
                className="inline-flex items-center gap-0.5 rounded-lg bg-muted/60 p-0.5 text-xs"
              >
                <button
                  type="button"
                  aria-pressed={!showNews}
                  onClick={openThreads}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 font-medium transition-colors",
                    !showNews
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <MessagesSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  Threads
                </button>
                <button
                  type="button"
                  aria-pressed={showNews}
                  onClick={openNewsFeed}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 font-medium transition-colors",
                    showNews
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  News feed
                </button>
              </div>

              {showNews && isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => setComposingStory((value) => !value)}
                  aria-expanded={composingStory}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 sm:px-4"
                >
                  {composingStory ? <X className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
                  <span className="hidden sm:inline">{composingStory ? "Close" : "Share story"}</span>
                  <span className="sr-only sm:hidden">{composingStory ? "Close" : "Share story"}</span>
                </button>
              ) : null}

              {!showNews && isAuthenticated && canPostHere ? (
                <button
                  type="button"
                  onClick={() => setComposing((value) => !value)}
                  aria-expanded={composing}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 sm:px-4"
                >
                  {composing ? <X className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
                  <span className="hidden sm:inline">{composing ? "Close" : "New thread"}</span>
                  <span className="sr-only sm:hidden">{composing ? "Close" : "New thread"}</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </header>

        {showReports ? (
          <ForumReportsPanel />
        ) : showNews ? (
          <ForumNewsFeed
            isAuthenticated={isAuthenticated}
            composing={composingStory}
            onComposingChange={setComposingStory}
            onViewerChange={setViewer}
          />
        ) : (
          <>
            {!isAuthenticated ? (
              <p className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
                <a href="/login" className="font-medium text-primary hover:underline">
                  Sign in
                </a>{" "}
                to start a thread, reply and react.
              </p>
            ) : null}

            {isAuthenticated && composing ? (
              <section aria-label="Start a thread" className="rounded-lg border border-border bg-card p-3 text-card-foreground">
                <NewThreadForm
                  key={category ?? "all"}
                  onSubmit={handleCreate}
                  defaultCategory={category ?? undefined}
                  canModerate={canModerate}
                  onCancel={() => setComposing(false)}
                  autoFocus
                />
              </section>
            ) : null}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <form role="search" onSubmit={handleSearchSubmit} className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <input
                  type="search"
                  value={searchDraft}
                  onChange={(event) => setSearchDraft(event.target.value)}
                  maxLength={MAX_FORUM_SEARCH_LENGTH}
                  placeholder={activeCategory ? `Search ${activeCategory.label}` : "Search the forums"}
                  aria-label="Search threads"
                  className="h-9 w-full rounded-md border border-border bg-background pl-8 pr-8 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                />
                {searchDraft ? (
                  <button
                    type="button"
                    onClick={clearSearch}
                    aria-label="Clear search"
                    className="absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </form>

              <div className="flex items-center gap-2">
                <div role="group" aria-label="Sort threads" className="flex items-center gap-0.5 rounded-lg bg-muted/60 p-0.5 text-xs">
                  {FORUM_SORT_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={sort === option.id}
                      title={option.hint}
                      onClick={() => handleSortChange(option.id)}
                      className={cn(
                        "h-8 rounded-md px-2.5 font-medium transition-colors",
                        sort === option.id
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                {category && channelUnread > 0 ? (
                  <button
                    type="button"
                    onClick={() => void handleMarkRead(category)}
                    title="Mark this channel read"
                    aria-label="Mark channel read"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <CheckCheck className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>

            {q && loadState === "ready" ? (
              <p className="-mt-1 text-sm text-muted-foreground" role="status">
                Results for <span className="font-medium text-foreground">&ldquo;{q}&rdquo;</span>
                {activeCategory ? ` in ${activeCategory.label}` : ""}
              </p>
            ) : null}

            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}{" "}
                {loadState === "error" && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setRetryToken((token) => token + 1);
                    }}
                    className="font-medium underline"
                  >
                    Try again
                  </button>
                )}
              </p>
            ) : null}

            {loadState === "loading" ? (
              <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Loading threads…
              </div>
            ) : null}

            {pinned.length > 0 ? (
              <section aria-label="Pinned threads">
                <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <Pin className="h-3 w-3" aria-hidden="true" />
                  Pinned
                </h3>
                <ul className="rounded-lg border border-border bg-card">
                  {pinned.map((thread) => (
                    <ForumThreadRow
                      key={thread.id}
                      thread={thread}
                      canLike={viewer !== null}
                      showCategory={category === null}
                      onLikeChange={handleLikeChange}
                    />
                  ))}
                </ul>
              </section>
            ) : null}

            {loadState === "ready" && threads.length === 0 && pinned.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
                {q
                  ? "No threads match that search."
                  : sort === "unanswered"
                    ? "Every thread here has a reply. Nice work."
                    : `${activeCategory ? `No threads in ${activeCategory.label} yet.` : "No threads yet."}${
                        viewer ? " Start the first one." : " Sign in to start the discussion."
                      }`}
              </p>
            ) : null}

            {threads.length > 0 ? (
              <section aria-label="Threads">
                {pinned.length > 0 ? (
                  <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Threads
                  </h3>
                ) : null}
                <ul className="rounded-lg border border-border bg-card">
                  {threads.map((thread) => (
                    <ForumThreadRow
                      key={thread.id}
                      thread={thread}
                      canLike={viewer !== null}
                      showCategory={category === null}
                      onLikeChange={handleLikeChange}
                    />
                  ))}
                </ul>
              </section>
            ) : null}

            {nextCursor ? (
              <button
                type="button"
                onClick={() => void handleLoadMore()}
                disabled={loadingMore}
                className="inline-flex h-9 items-center justify-center gap-2 self-center rounded-full border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-50"
              >
                {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                {loadingMore ? "Loading…" : "Load more"}
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
