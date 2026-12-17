/**
 * @fileoverview News Stream panel — the activity feed of new rounds, new
 * files and forum activity, built from `state/newsStream.ts`'s
 * `buildNewsFeed` (the Argument Library digests plus the caller's
 * `extraItems`). Filter tabs are shown only for categories the feed has.
 *
 * Reads localStorage on mount only (client-side), so it renders a loading
 * state during SSR/hydration rather than throwing, matching every other
 * panel in this package (e.g. `DailyBestCardPanel.tsx`). Also subscribes to
 * the `storage` event (`isNewsStreamLiveUpdateStorageEvent`) so a new
 * announcement, or a read/like made in another tab, refreshes this feed
 * without a manual reload — the same cross-tab live-update mechanism
 * `DailyBestCardPanel.tsx` uses.
 *
 * An optional `extraItems` prop is threaded straight into `buildNewsFeed`,
 * this panel's composition point for a source this package can't produce
 * itself without a dependency cycle (e.g. `debate-round`'s
 * `coachingSessionNews()`, passed in from `apps/debate-ai.com/app/news/page.tsx`).
 * Held in a ref rather than a `buildNewsFeed` dependency so a caller passing
 * a fresh array literal each render doesn't re-trigger the mount effect; the
 * feed rebuilds only when the set of extra item ids changes (items fetched
 * after mount, such as the "Following" items for followed teams and schools).
 *
 * An optional `syncRemote` prop closes `packages/platform/debate-help-docs/content/docs/internals/news-stream.mdx`'s
 * "Read/like state is per-browser" Known gap the same way `extraItems`
 * closes the coaching-sessions gap: this package has no way to call the
 * app's `/api/settings` route without a dependency this shared package
 * can't take, so the app layer (`useNewsStreamSync`, wired in from
 * `apps/debate-ai.com/app/news/NewsPageContent.tsx`) passes in
 * `hydrate`/`pushRead`/`pushLiked` functions instead. `hydrate` runs once
 * on mount, merging any account-synced ids into this browser's local
 * viewer state (`mergeRemoteViewerState`) before the feed's first read/like
 * render; `pushRead`/`pushLiked` fire best-effort (fire-and-forget, no
 * await, no error surfaced to the UI) after each local mutation, mirroring
 * `useFavoriteTools`'s "local apply is never blocked by a sync failure"
 * convention. Each push sends only the single id just marked read/toggled,
 * not this browser's whole read/liked list — `useNewsStreamSync`'s
 * `recordNewsRead`/`addNewsLiked`/`removeNewsLiked` ops resolve against the
 * account's *current* stored list server-side, the same lost-update fix
 * `favoriteTools`/`recentTools` already use, since two tabs marking
 * different items read/liked close together would otherwise race a
 * whole-list PUT (see `news-stream.mdx`'s Known gaps). A caller with no
 * signed-in session (or that omits the prop entirely) gets the exact prior
 * local-only behavior.
 *
 * @module panels/NewsStreamPanel
 */

"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Bell, Building2, FileText, GraduationCap, Heart, MessagesSquare, Video, UserCheck } from "lucide-react"
import { Badge } from "@debate-ai/research-evidence/src/ui/primitives/badge"
import { Button } from "@debate-ai/research-evidence/src/ui/primitives/button"
import { Card, CardContent } from "@debate-ai/research-evidence/src/ui/primitives/card"
import { cn } from "@debate-ai/research-evidence/src/ui/lib/utils"
import {
  buildNewsFeed,
  isNewsItemLiked,
  isNewsItemRead,
  markNewsItemRead,
  mergeRemoteViewerState,
  toggleNewsItemLiked,
} from "../state/newsStream"
import { NEWS_CATEGORY_LABELS, type NewsCategory, type NewsItem } from "../lib/news-stream"
import { isNewsStreamLiveUpdateStorageEvent } from "@debate-ai/research-evidence/src/state/live-update"

const CATEGORY_ICON: Record<NewsCategory, typeof Bell> = {
  rounds: Video,
  files: FileText,
  forums: MessagesSquare,
  following: UserCheck,
  coaching: GraduationCap,
  organizations: Building2,
}

/** Filter tab order; a category only gets a tab when the feed has an item in it. */
const CATEGORY_ORDER: NewsCategory[] = ["organizations", "rounds", "files", "forums", "following", "coaching"]

/**
 * The feed's source chips: Debate AI's own items (everything an organization
 * did not post) sit beside the Organizations category, so the feed can be read
 * as "us" or "them". `debate-ai` is a filter, not a category.
 */
type NewsFilter = NewsCategory | "all" | "debate-ai"

function relativeTime(timestamp: number): string {
  const diffMs = Date.now() - timestamp
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24))
  if (diffDays <= 0) return "Today"
  if (diffDays === 1) return "Yesterday"
  if (diffDays < 30) return `${diffDays} days ago`
  const diffMonths = Math.round(diffDays / 30)
  return `${diffMonths} month${diffMonths === 1 ? "" : "s"} ago`
}

function NewsItemRow({
  item,
  read,
  liked,
  onRead,
  onToggleLike,
}: {
  item: NewsItem
  read: boolean
  liked: boolean
  onRead: () => void
  onToggleLike: () => void
}) {
  const Icon = CATEGORY_ICON[item.category]
  const source = item.source
  return (
    <Card
      className={cn("transition-colors", !read && "border-primary/40 bg-primary/[0.03]")}
      onMouseEnter={onRead}
    >
      <CardContent className="flex items-start gap-3 py-4">
        {source?.logo ? (
          <img src={source.logo} alt="" className="mt-0.5 h-8 w-8 shrink-0 rounded-md border object-cover" loading="lazy" />
        ) : (
          <Icon className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1">
          {source ? (
            <a href={source.href} className="mb-0.5 block text-xs font-medium text-muted-foreground hover:text-foreground hover:underline">
              {source.name}
            </a>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-foreground">{item.title}</span>
            <Badge variant="outline" className="text-[10px]">
              {NEWS_CATEGORY_LABELS[item.category]}
            </Badge>
            {!read && <Badge className="text-[10px]">New</Badge>}
          </div>
          <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{item.body}</p>
          <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
            <span>{relativeTime(item.timestamp)}</span>
            {item.href && (
              <a href={item.href} className="font-medium text-foreground hover:underline">
                View →
              </a>
            )}
            <button
              type="button"
              onClick={onToggleLike}
              className={cn(
                "flex items-center gap-1 hover:text-foreground",
                liked && "text-rose-500 hover:text-rose-500",
              )}
              aria-pressed={liked}
            >
              <Heart className={cn("h-3.5 w-3.5", liked && "fill-current")} />
              {liked ? "Liked" : "Like"}
            </button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

/** App-injected account sync — see this file's fileoverview. */
export interface NewsStreamSyncAdapter {
  /** Resolves to the signed-in user's account-synced read/liked ids, or `null` when signed out/unavailable. Called once on mount. */
  hydrate: () => Promise<{ read: string[]; liked: string[] } | null>
  /** Best-effort push of a single "mark read" op after a new item is marked read. */
  pushRead: (id: string) => void
  /** Best-effort push of a single like/unlike op after a like is toggled — `liked` is the item's new state. */
  pushLiked: (id: string, liked: boolean) => void
}

/**
 * Renders the News Stream: new rounds, files and forum activity,
 * newest first, filterable by category, with per-viewer read/like state.
 *
 * @param extraItems Caller-supplied `NewsItem`s to fold into the feed
 *   alongside this package's own sources — see this file's fileoverview.
 * @param syncRemote Caller-supplied account sync adapter — see this file's
 *   fileoverview. Omit for local-only (signed-out or no sync wired up)
 *   behavior, unchanged from before this prop existed.
 */
export function NewsStreamPanel({
  extraItems = [],
  syncRemote,
}: { extraItems?: NewsItem[]; syncRemote?: NewsStreamSyncAdapter } = {}) {
  const [items, setItems] = useState<NewsItem[] | null>(null)
  const [filter, setFilter] = useState<NewsFilter>("all")
  // Bumped on every read/like toggle to re-derive the read/liked maps below
  // without re-sorting the feed itself.
  const [viewerTick, setViewerTick] = useState(0)

  const extraItemsRef = useRef(extraItems)
  extraItemsRef.current = extraItems
  const syncRemoteRef = useRef(syncRemote)
  syncRemoteRef.current = syncRemote

  useEffect(() => {
    setItems(buildNewsFeed(extraItemsRef.current))
    syncRemoteRef.current?.hydrate().then((remote) => {
      if (remote && mergeRemoteViewerState(remote)) {
        setViewerTick((t) => t + 1)
      }
    })
  }, [])

  // `extraItems` that arrive after mount (the followed teams' and schools'
  // items are fetched) rebuild the feed. Keyed on the ids, so a caller's
  // fresh array literal with the same items changes nothing.
  const extraItemsKey = extraItems.map((item) => item.id).join("|")
  const mounted = useRef(false)
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      return
    }
    setItems(buildNewsFeed(extraItemsRef.current))
  }, [extraItemsKey])

  /**
   * Cross-tab live update: rebuild the feed and bump `viewerTick` whenever
   * another tab announces a Daily Best Card/Contributor Awards winner, or
   * toggles read/like state on a news item. A `storage` event never fires
   * in the tab that made the write, only in other tabs.
   */
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isNewsStreamLiveUpdateStorageEvent(event)) return
      setItems(buildNewsFeed(extraItemsRef.current))
      setViewerTick((t) => t + 1)
    }
    window.addEventListener("storage", handleStorage)
    return () => window.removeEventListener("storage", handleStorage)
  }, [])

  const filters = useMemo(() => {
    const present = new Set((items ?? []).map((item) => item.category))
    return [
      { value: "all" as const, label: "All" },
      ...(present.has("organizations") && (items ?? []).some((item) => !item.source)
        ? [{ value: "debate-ai" as const, label: "Debate AI" }]
        : []),
      ...CATEGORY_ORDER.filter((category) => present.has(category)).map((category) => ({
        value: category,
        label: NEWS_CATEGORY_LABELS[category],
      })),
    ]
  }, [items])

  const visible = useMemo(
    () =>
      (items ?? []).filter((item) =>
        filter === "all" ? true : filter === "debate-ai" ? !item.source : item.category === filter,
      ),
    [items, filter],
  )

  const handleRead = (id: string) => {
    if (isNewsItemRead(id)) return
    markNewsItemRead(id)
    setViewerTick((t) => t + 1)
    syncRemoteRef.current?.pushRead(id)
  }

  const handleToggleLike = (id: string) => {
    const liked = toggleNewsItemLiked(id)
    setViewerTick((t) => t + 1)
    syncRemoteRef.current?.pushLiked(id, liked)
  }

  if (items === null) {
    return <p className="text-sm text-muted-foreground">Loading news…</p>
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <Button
            key={f.value}
            type="button"
            size="sm"
            variant={filter === f.value ? "default" : "outline"}
            onClick={() => setFilter(f.value)}
          >
            {f.label}
          </Button>
        ))}
      </div>
      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {items.length === 0 ? "No news yet." : "Nothing in this category yet."}
        </p>
      ) : (
        <div className="flex flex-col gap-3" key={viewerTick}>
          {visible.map((item) => (
            <NewsItemRow
              key={item.id}
              item={item}
              read={isNewsItemRead(item.id)}
              liked={isNewsItemLiked(item.id)}
              onRead={() => handleRead(item.id)}
              onToggleLike={() => handleToggleLike(item.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
