/**
 * Data helpers for the signed-in user's recent saved work — the newest docs,
 * flows, rounds and practice debates vs AI read from their account's SQL rows
 * by `GET /api/settings/saved-data/recent`. A title search (`?q=`) also
 * returns word-count rounds, drill sets, judge decisions and sent speeches.
 * Shared by the homepage's "Continue where you left off" strip (`ContinueWork.tsx`) and the app-wide
 * Ctrl/Cmd-K palette's "Saved work" group (`GlobalCommandPalette.tsx`), so the
 * two always agree on what a well-formed item is and where it opens.
 */

import type { ComponentType } from "react"
import { Bot, Dumbbell, FileText, Gavel, Hash, Network, Send, Swords } from "lucide-react"

/**
 * Kinds the recent feed returns; mirrors `SAVED_WORK_SEARCH_KINDS` in the app's
 * `lib/saved-data/saved-recent-work.ts`. The newest-first list only holds the
 * first four; the last four come back from a title search.
 */
export type RecentWorkKind =
  | "docs"
  | "flows"
  | "rounds"
  | "practiceRounds"
  | "wordCountRounds"
  | "drills"
  | "judgeDecisions"
  | "speeches"

/** One item of the recent feed, as the route returns it. */
export interface RecentWorkItem {
  id: number
  kind: RecentWorkKind
  title: string
  updatedAt: string
  href: string | null
}

/** The route's path, without a query string. */
export const RECENT_WORK_PATH = "/api/settings/saved-data/recent"

/** The route accepts `limit` from 1 to 24. */
const MAX_LIMIT = 24

/** URL for the `limit` newest items, clamped to the route's 1..24 range. */
export function recentWorkUrl(limit: number): string {
  const n = Math.min(MAX_LIMIT, Math.max(1, Math.floor(Number.isFinite(limit) ? limit : 1)))
  return `${RECENT_WORK_PATH}?limit=${n}`
}

/** Longest search the route accepts (`RECENT_WORK_QUERY_MAX` in the app); longer text is clipped. */
export const SAVED_WORK_SEARCH_MAX = 100

/**
 * URL for up to `limit` saved items whose title contains every word of `query`, searched
 * across everything in the account rather than just the newest few. The query
 * is trimmed and clipped to {@link SAVED_WORK_SEARCH_MAX} characters; a blank
 * one gives the plain newest-first URL.
 */
export function savedWorkSearchUrl(query: string, limit: number): string {
  const q = query.trim().slice(0, SAVED_WORK_SEARCH_MAX).trim()
  const base = recentWorkUrl(limit)
  return q ? `${base}&q=${encodeURIComponent(q)}` : base
}

/** Endpoint the homepage strip reads from (eight tiles). */
export const RECENT_WORK_URL = recentWorkUrl(8)

const KIND_META: Record<RecentWorkKind, { label: string; icon: ComponentType<{ className?: string }> }> = {
  docs: { label: "Doc", icon: FileText },
  flows: { label: "Flow", icon: Network },
  rounds: { label: "Round", icon: Swords },
  practiceRounds: { label: "vs AI", icon: Bot },
  wordCountRounds: { label: "Word count", icon: Hash },
  drills: { label: "Drills", icon: Dumbbell },
  judgeDecisions: { label: "Decision", icon: Gavel },
  speeches: { label: "Sent speech", icon: Send },
}

const KINDS = Object.keys(KIND_META) as RecentWorkKind[]

/** Short label for a kind's chip ("Doc", "Flow", "Round", "vs AI", "Word count", "Drills", "Decision", "Sent speech"). */
export function recentKindLabel(kind: RecentWorkKind): string {
  return KIND_META[kind].label
}

/** The lucide icon drawn for a kind. */
export function recentKindIcon(kind: RecentWorkKind): ComponentType<{ className?: string }> {
  return KIND_META[kind].icon
}

/** "just now" / "5 min ago" / "3 h ago" / "yesterday" / "4 days ago" / a date, for an ISO timestamp. */
export function relativeTime(iso: string, now: number = Date.now()): string {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return ""
  const minutes = Math.max(0, Math.floor((now - then) / 60_000))
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.floor(hours / 24)
  if (days === 1) return "yesterday"
  if (days < 30) return `${days} days ago`
  return new Date(then).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
}

/** Keeps only well-formed items with a link, so a malformed response can't break the page. */
export function parseRecentWork(body: unknown): RecentWorkItem[] {
  const items = (body as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) return []
  return items.filter(
    (i): i is RecentWorkItem =>
      !!i &&
      typeof i === "object" &&
      typeof (i as RecentWorkItem).id === "number" &&
      KINDS.includes((i as RecentWorkItem).kind) &&
      typeof (i as RecentWorkItem).title === "string" &&
      typeof (i as RecentWorkItem).updatedAt === "string" &&
      typeof (i as RecentWorkItem).href === "string",
  )
}

/**
 * Fetches and parses the recent feed, telling "nothing to show" apart from
 * "couldn't load". Resolves to the parsed items when the request succeeds, to
 * `[]` when the reader is signed out (401/403) — the strip should go away —
 * and to `null` when the server errors, the body isn't JSON, the network fails
 * or the request is aborted, so a refresh can keep what it already shows.
 * Never rejects.
 */
export async function loadRecentWork(url: string, signal?: AbortSignal): Promise<RecentWorkItem[] | null> {
  try {
    const res = await fetch(url, { credentials: "same-origin", signal })
    if (res.status === 401 || res.status === 403) return []
    if (!res.ok) return null
    return parseRecentWork(await res.json())
  } catch {
    return null
  }
}

/** The palette's opening read: the items, and whether the account answered at all. */
export interface RecentWorkFeed {
  items: RecentWorkItem[]
  /**
   * `true` when the route answered with a list (the reader is signed in, even
   * with nothing saved); `false` when signed out, on a server error, a bad
   * body, a network failure or an abort.
   */
  account: boolean
}

/**
 * Fetches and parses the recent feed, also telling whether the account
 * answered, so the palette knows a title search is worth asking for even when
 * the newest list is short or empty (a search reaches kinds that list never
 * holds). Never rejects.
 */
export async function loadRecentWorkFeed(url: string, signal?: AbortSignal): Promise<RecentWorkFeed> {
  try {
    const res = await fetch(url, { credentials: "same-origin", signal })
    if (!res.ok) return { items: [], account: false }
    const body: unknown = await res.json()
    const listed = Array.isArray((body as { items?: unknown } | null)?.items)
    return { items: parseRecentWork(body), account: listed }
  } catch {
    return { items: [], account: false }
  }
}

/**
 * Fetches and parses the recent feed. Resolves to `[]` — never rejects — when
 * the reader is signed out (401), the server errors, the body is malformed or
 * the network fails, so callers can treat "nothing saved" and "couldn't load"
 * alike and simply show nothing. An aborted request also resolves to `[]`.
 */
export async function fetchRecentWork(url: string, signal?: AbortSignal): Promise<RecentWorkItem[]> {
  return (await loadRecentWork(url, signal)) ?? []
}

/**
 * Shortest gap between two refreshes of the homepage strip when the tab is
 * shown again, so flicking between tabs doesn't refetch every time.
 */
export const RECENT_WORK_REFRESH_MIN_MS = 30_000

/**
 * Whether the homepage strip should refetch now that the tab is visible again:
 * the page is visible and the last load started at least
 * {@link RECENT_WORK_REFRESH_MIN_MS} ago (a clock that went backwards counts
 * as due, so a changed system time can't freeze the strip).
 */
export function isRecentWorkRefreshDue(
  lastLoadAt: number,
  now: number,
  visibility: DocumentVisibilityState | string,
): boolean {
  if (visibility !== "visible") return false
  const elapsed = now - lastLoadAt
  return elapsed < 0 || elapsed >= RECENT_WORK_REFRESH_MIN_MS
}

/**
 * Items whose title — or kind label ("flow", "vs ai", "decision") — contains every
 * whitespace-separated word of `query`, case-insensitively, in feed order
 * (newest first). An empty query matches nothing: the palette lists saved
 * work in its browse view instead.
 */
export function matchRecentWork(items: readonly RecentWorkItem[], query: string): RecentWorkItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  return items.filter((item) => {
    const haystack = `${item.title} ${recentKindLabel(item.kind)}`.toLowerCase()
    return words.every((w) => haystack.includes(w))
  })
}

/** Stable identity of a saved item across lists: its kind plus its id. */
export function recentWorkKey(item: Pick<RecentWorkItem, "kind" | "id">): string {
  return `${item.kind}:${item.id}`
}

/**
 * The palette's Saved work results for a query: the matches among the newest
 * items it already has (`local`, from {@link matchRecentWork}) first, then the
 * account-wide title search (`remote`) without the ones already listed, at
 * most `max` rows.
 */
export function mergeSavedWorkResults(
  local: readonly RecentWorkItem[],
  remote: readonly RecentWorkItem[],
  max: number,
): RecentWorkItem[] {
  const seen = new Set<string>()
  const out: RecentWorkItem[] = []
  for (const item of [...local, ...remote]) {
    if (out.length >= max) break
    const key = recentWorkKey(item)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}
