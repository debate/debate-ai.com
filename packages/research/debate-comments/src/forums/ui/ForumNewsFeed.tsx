"use client";

/**
 * @fileoverview The Forums News Feed — browse debate stories by topic, sort by
 * Trending / Top voted / Latest, upvote favorites, and share new stories.
 *
 * Syncs `topic`, `storySort`, and `q` with the page query string so filtered
 * story views are shareable links that survive reloads.
 *
 * @module debate-comments/forums/ui/ForumNewsFeed
 */

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Clock, Flame, Loader2, Search, Trophy, X } from "lucide-react";

import { cn } from "../../cn";
import {
  applyNewsVoteUpdate,
  createForumNewsStory,
  deleteForumNewsStory,
  fetchForumNewsStories,
} from "../news-client";
import {
  DEFAULT_FORUM_NEWS_SORT,
  DEFAULT_NEWS_FEED_LIMIT,
  FORUM_NEWS_TOPICS,
  MAX_NEWS_SEARCH_LENGTH,
  forumNewsTopicLabel,
  isForumNewsSort,
  isForumNewsTopicId,
  type ForumNewsSort,
  type ForumNewsStory,
  type ForumNewsTopicId,
  type ForumNewsVoteResult,
} from "../news-types";
import type { ForumViewer } from "../types";
import { ForumNewsStoryCard } from "./ForumNewsStoryCard";
import { NewNewsStoryForm } from "./NewNewsStoryForm";

type LoadState = "loading" | "ready" | "error";

export const FORUM_NEWS_SORT_OPTIONS: readonly {
  id: ForumNewsSort;
  label: string;
  hint: string;
}[] = [
  { id: "trending", label: "Trending", hint: "Fresh stories rising with community votes" },
  { id: "top", label: "Top voted", hint: "Most upvoted stories first" },
  { id: "new", label: "Latest", hint: "Most recently shared stories first" },
];

export interface ForumNewsFeedProps {
  /** Whether the visitor is signed in (controls voting and the story composer). */
  isAuthenticated: boolean;
  /** Controlled composer visibility when the host header owns the "Share story" button. */
  composing?: boolean;
  onComposingChange?: (open: boolean) => void;
  /** Reports the server's hydrated viewer upward (e.g. so the Forums sidebar knows moderation access). */
  onViewerChange?: (viewer: ForumViewer | null) => void;
}

interface NewsFeedUrlParams {
  topic?: ForumNewsTopicId | null;
  sort?: ForumNewsSort;
  q?: string;
}

function readNewsParams(): NewsFeedUrlParams {
  if (typeof window === "undefined") return {};
  const params = new URLSearchParams(window.location.search);
  const topic = params.get("topic");
  const sort = params.get("storySort");
  const q = params.get("q");
  return {
    topic: topic === "all" ? null : isForumNewsTopicId(topic) ? topic : undefined,
    sort: isForumNewsSort(sort) ? sort : undefined,
    q: q ? q.slice(0, MAX_NEWS_SEARCH_LENGTH) : undefined,
  };
}

function writeNewsParams(topic: ForumNewsTopicId | null, sort: ForumNewsSort, q: string) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  const set = (key: string, value: string | null) => {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  };
  set("topic", topic);
  set("storySort", sort !== DEFAULT_FORUM_NEWS_SORT ? sort : null);
  set("q", q || null);
  window.history.replaceState(window.history.state, "", url.toString());
}

function SortIcon({ sort }: { sort: ForumNewsSort }) {
  if (sort === "trending") return <Flame className="h-3.5 w-3.5" aria-hidden="true" />;
  if (sort === "top") return <Trophy className="h-3.5 w-3.5" aria-hidden="true" />;
  return <Clock className="h-3.5 w-3.5" aria-hidden="true" />;
}

export function ForumNewsFeed({
  isAuthenticated,
  composing: controlledComposing,
  onComposingChange,
  onViewerChange,
}: ForumNewsFeedProps) {
  const [topic, setTopic] = useState<ForumNewsTopicId | null>(null);
  const [sort, setSort] = useState<ForumNewsSort>(DEFAULT_FORUM_NEWS_SORT);
  const [q, setQ] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [paramsRead, setParamsRead] = useState(false);

  const [stories, setStories] = useState<ForumNewsStory[]>([]);
  const [viewer, setViewer] = useState<ForumViewer | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [authNotice, setAuthNotice] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [internalComposing, setInternalComposing] = useState(false);
  const composing = controlledComposing ?? internalComposing;
  const setComposing = useCallback(
    (next: boolean) => {
      setInternalComposing(next);
      onComposingChange?.(next);
    },
    [onComposingChange],
  );

  useEffect(() => {
    const fromUrl = readNewsParams();
    if (fromUrl.topic !== undefined) setTopic(fromUrl.topic);
    if (fromUrl.sort !== undefined) setSort(fromUrl.sort);
    if (fromUrl.q !== undefined) {
      setQ(fromUrl.q);
      setSearchDraft(fromUrl.q);
    }
    setParamsRead(true);
  }, []);

  useEffect(() => {
    if (!paramsRead) return;
    let cancelled = false;

    setLoadState("loading");
    setStories([]);
    setNextCursor(null);
    fetchForumNewsStories({
      limit: DEFAULT_NEWS_FEED_LIMIT,
      topic,
      sort,
      ...(q ? { q } : {}),
    })
      .then((feed) => {
        if (cancelled) return;
        setStories(feed.stories);
        setViewer(feed.viewer);
        onViewerChange?.(feed.viewer);
        setNextCursor(feed.nextCursor);
        setLoadState("ready");
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : "Could not load the news feed.");
        setLoadState("error");
      });

    return () => {
      cancelled = true;
    };
  }, [retryToken, topic, sort, q, paramsRead, onViewerChange]);

  useEffect(() => {
    if (!paramsRead) return;
    const trimmed = searchDraft.trim();
    if (trimmed === q) return;
    const timer = setTimeout(() => {
      setQ(trimmed);
      writeNewsParams(topic, sort, trimmed);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchDraft, q, topic, sort, paramsRead]);

  const handleTopicChange = useCallback(
    (next: ForumNewsTopicId | null) => {
      setError(null);
      setTopic(next);
      writeNewsParams(next, sort, q);
    },
    [sort, q],
  );

  const handleSortChange = useCallback(
    (next: ForumNewsSort) => {
      setError(null);
      setSort(next);
      writeNewsParams(topic, next, q);
    },
    [topic, q],
  );

  const handleSearchSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmed = searchDraft.trim();
      setError(null);
      setQ(trimmed);
      writeNewsParams(topic, sort, trimmed);
    },
    [searchDraft, topic, sort],
  );

  const clearSearch = useCallback(() => {
    setSearchDraft("");
    setQ("");
    writeNewsParams(topic, sort, "");
  }, [topic, sort]);

  const handleCreate = useCallback(
    async (payload: {
      title: string;
      summary: string;
      url?: string | null;
      sourceName?: string | null;
      topic: ForumNewsTopicId;
    }) => {
      const created = await createForumNewsStory(payload);
      if (topic === null || created.topic === topic) {
        setStories((current) => [created, ...current]);
      }
      setError(null);
      setComposing(false);
    },
    [topic, setComposing],
  );

  const handleVoteChange = useCallback((result: ForumNewsVoteResult) => {
    setStories((current) => applyNewsVoteUpdate(current, result));
  }, []);

  const handleDelete = useCallback(async (storyId: string) => {
    setDeletingId(storyId);
    setError(null);
    try {
      await deleteForumNewsStory(storyId);
      setStories((current) => current.filter((story) => story.id !== storyId));
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not remove that story.");
    } finally {
      setDeletingId(null);
    }
  }, []);

  const handleLoadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await fetchForumNewsStories({
        limit: DEFAULT_NEWS_FEED_LIMIT,
        cursor: nextCursor,
        topic,
        sort,
        ...(q ? { q } : {}),
      });
      setStories((current) => [...current, ...page.stories]);
      setNextCursor(page.nextCursor);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not load more stories.");
    } finally {
      setLoadingMore(false);
    }
  }, [nextCursor, loadingMore, topic, sort, q]);

  const canVote = viewer !== null || isAuthenticated;
  const canModerate = viewer?.canModerate === true;

  return (
    <div className="flex flex-col gap-4" data-testid="forum-news-feed">
      {!isAuthenticated ? (
        <p
          role={authNotice ? "status" : undefined}
          className={cn(
            "rounded-lg border px-4 py-3 text-sm transition-colors",
            authNotice
              ? "border-primary/50 bg-primary/10 text-foreground"
              : "border-border bg-muted/40 text-muted-foreground",
          )}
        >
          <a href="/login" className="font-medium text-primary hover:underline">
            Sign in
          </a>{" "}
          to upvote your favorite stories and share debate news with the community.
        </p>
      ) : null}

      {isAuthenticated && composing ? (
        <section
          aria-label="Share a story"
          className="rounded-xl border border-border bg-card p-3.5 text-card-foreground sm:p-4"
        >
          <h3 className="mb-2.5 text-sm font-semibold text-foreground">Share a debate story</h3>
          <NewNewsStoryForm
            key={topic ?? "all"}
            onSubmit={handleCreate}
            defaultTopic={topic ?? undefined}
            onCancel={() => setComposing(false)}
            autoFocus
          />
        </section>
      ) : null}

      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <form role="search" onSubmit={handleSearchSubmit} className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              maxLength={MAX_NEWS_SEARCH_LENGTH}
              placeholder={topic ? `Search ${forumNewsTopicLabel(topic)} stories` : "Search stories, topics, or sources"}
              aria-label="Search stories"
              className="h-9 w-full rounded-md border border-border bg-background pl-8 pr-8 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
            {searchDraft ? (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Clear story search"
                className="absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </form>

          <div
            role="group"
            aria-label="Sort stories"
            className="flex items-center gap-0.5 self-start rounded-lg bg-muted/60 p-0.5 text-xs sm:self-auto"
          >
            {FORUM_NEWS_SORT_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={sort === option.id}
                title={option.hint}
                onClick={() => handleSortChange(option.id)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 font-medium transition-colors",
                  sort === option.id
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <SortIcon sort={option.id} />
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <nav aria-label="Story topics" className="-mx-1 overflow-x-auto px-1 pb-0.5">
          <ul className="flex gap-1.5 sm:flex-wrap">
            <li>
              <button
                type="button"
                aria-pressed={topic === null}
                onClick={() => handleTopicChange(null)}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-xs font-medium transition-colors",
                  topic === null
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-accent",
                )}
              >
                All topics
              </button>
            </li>
            {FORUM_NEWS_TOPICS.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  aria-pressed={topic === entry.id}
                  title={entry.description}
                  onClick={() => handleTopicChange(entry.id)}
                  className={cn(
                    "inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-xs font-medium transition-colors",
                    topic === entry.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:bg-accent",
                  )}
                >
                  {entry.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      {q && loadState === "ready" ? (
        <p className="-mt-1 text-sm text-muted-foreground" role="status">
          Stories matching <span className="font-medium text-foreground">&ldquo;{q}&rdquo;</span>
          {topic ? ` in ${forumNewsTopicLabel(topic)}` : ""}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}{" "}
          {loadState === "error" ? (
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
          ) : null}
        </p>
      ) : null}

      {loadState === "loading" ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading stories…
        </div>
      ) : null}

      {loadState === "ready" && stories.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
          {q
            ? "No stories match that search."
            : `${topic ? `No stories in ${forumNewsTopicLabel(topic)} yet.` : "No stories shared yet."}${
                canVote ? " Share the first one." : " Sign in to share the first story."
              }`}
        </p>
      ) : null}

      {stories.length > 0 ? (
        <ol aria-label="Debate news stories" className="flex flex-col gap-3">
          {stories.map((story, index) => {
            const canDelete = Boolean(viewer && (viewer.id === story.author.id || canModerate));
            return (
              <ForumNewsStoryCard
                key={story.id}
                story={story}
                rank={sort !== "new" && !q ? index + 1 : undefined}
                canVote={canVote}
                canDelete={canDelete}
                deleting={deletingId === story.id}
                onVoteChange={handleVoteChange}
                onRequireAuth={() => setAuthNotice(true)}
                onSelectTopic={handleTopicChange}
                onDelete={(id) => void handleDelete(id)}
              />
            );
          })}
        </ol>
      ) : null}

      {nextCursor ? (
        <button
          type="button"
          onClick={() => void handleLoadMore()}
          disabled={loadingMore}
          className="inline-flex h-9 items-center justify-center gap-2 self-center rounded-full border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-50"
        >
          {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          {loadingMore ? "Loading…" : "Load more stories"}
        </button>
      ) : null}
    </div>
  );
}
