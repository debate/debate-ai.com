/**
 * @fileoverview Client side of the Ctrl/Cmd-K palette's **Tool data** group:
 * the signed-in reader's synced tool records (judge profiles, opponent team
 * profiles, flashcards, dictionary words…) found by title through
 * `GET /api/settings/saved-data/tools?q=` (`saved-tool-record-search.ts` in
 * `apps/debate-web`). Settings no longer lists those records, so this is
 * where a reader finds one by name. With the box empty, the group lists the
 * most recently saved records instead (`?recent=1`, {@link recentToolRecordsUrl}).
 *
 * @module lib/ui/features/tool-record-search
 */

/** The search route; one collection's records are under `/<collection>`. */
export const TOOL_RECORD_SEARCH_PATH = "/api/settings/saved-data/tools"

/** Longest search text the route accepts; longer input is clipped, not refused. */
export const TOOL_RECORD_SEARCH_QUERY_MAX = 100

/** One matching record, as the route returns it. */
export interface ToolRecordSearchItem {
  collection: string
  /** The tool's label ("Judge Profiles"), shown as the row's chip. */
  label: string
  id: number
  title: string
  updatedAt: string
  /** Where picking the row goes; `null` when the tool has no page any more. */
  href: string | null
}

/**
 * The search URL for `query` (trimmed, clipped to
 * {@link TOOL_RECORD_SEARCH_QUERY_MAX}), or `""` for a blank query. `q` comes
 * first so the URL never reads `&q=` like the saved-work search's.
 */
export function toolRecordSearchUrl(query: string, limit: number): string {
  const q = query.trim().slice(0, TOOL_RECORD_SEARCH_QUERY_MAX).trim()
  return q ? `${TOOL_RECORD_SEARCH_PATH}?q=${encodeURIComponent(q)}&limit=${limit}` : ""
}

/**
 * The URL of the reader's most recently saved tool records (the palette's
 * empty-box list); the route answers the same rows as a search, newest first.
 */
export function recentToolRecordsUrl(limit: number): string {
  return `${TOOL_RECORD_SEARCH_PATH}?recent=1&limit=${limit}`
}

/** The well-formed rows of a route answer; anything malformed is dropped. */
export function parseToolRecordSearch(body: unknown): ToolRecordSearchItem[] {
  const items = (body as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) return []
  return items.filter((raw): raw is ToolRecordSearchItem => {
    if (!raw || typeof raw !== "object") return false
    const i = raw as Record<string, unknown>
    return (
      typeof i.collection === "string" &&
      typeof i.label === "string" &&
      typeof i.id === "number" &&
      typeof i.title === "string" &&
      typeof i.updatedAt === "string" &&
      (i.href === null || (typeof i.href === "string" && i.href.startsWith("/") && !i.href.startsWith("//") && !i.href.startsWith("/\\")))
    )
  })
}

/**
 * Fetches and parses one search. Resolves to `[]` — never rejects — for a
 * blank URL, a signed-out reader, a server error, a malformed body, a
 * network failure or an abort, so the palette just leaves the group out.
 */
export async function fetchToolRecordSearch(url: string, signal?: AbortSignal): Promise<ToolRecordSearchItem[]> {
  if (!url) return []
  try {
    const res = await fetch(url, { credentials: "same-origin", signal })
    if (!res.ok) return []
    return parseToolRecordSearch(await res.json())
  } catch {
    return []
  }
}

/** The palette's cmdk value for a row; unique across collections. */
export function toolRecordValue(item: Pick<ToolRecordSearchItem, "collection" | "id">): string {
  return `tool-record-${item.collection}-${item.id}`
}
