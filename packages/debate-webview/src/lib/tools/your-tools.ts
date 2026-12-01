/**
 * @fileoverview Pure model for the Features page's "Your tools" strip
 * (`components/tools/favorites/YourTools.tsx`).
 *
 * Turns the two account-synced lists — starred tools (`user_settings.
 * favorite_tools`, `useFavoriteTools`) and recently opened tools
 * (`user_settings.recent_tools`, `useRecentTools`) — into the catalog
 * entries to show. Kept apart from the component so the ordering and
 * de-duplication rules are testable without the icon-laden `TOOL_GROUPS`.
 *
 * @module lib/tools/your-tools
 */

import { MAX_RECENT_TOOLS } from "../recentTools"

/** The least a catalog entry needs for the strip; `Tool` from `routes/tools/tool-groups` satisfies it. */
export interface YourToolsCatalogEntry {
  href: string
}

export interface YourTools<T extends YourToolsCatalogEntry> {
  /** Starred tools, in the order they were starred. */
  starred: T[]
  /** Recently opened tools that aren't starred, most recent first. */
  recent: T[]
}

/**
 * Resolves starred and recent hrefs against the catalog.
 *
 * - An href with no catalog entry (the tool was renamed or removed) is
 *   dropped rather than shown as a broken chip.
 * - A tool listed twice in one list is shown once.
 * - A starred tool is left out of `recent`, so no tool appears twice.
 * - `recent` holds at most `recentLimit` tools (the stored list's own cap
 *   by default).
 */
export function buildYourTools<T extends YourToolsCatalogEntry>(
  favorites: readonly string[],
  recent: readonly string[],
  catalog: readonly T[],
  { recentLimit = MAX_RECENT_TOOLS }: { recentLimit?: number } = {},
): YourTools<T> {
  const byHref = new Map<string, T>()
  for (const entry of catalog) {
    if (!byHref.has(entry.href)) byHref.set(entry.href, entry)
  }

  const seen = new Set<string>()
  const pick = (hrefs: readonly string[], limit: number): T[] => {
    const out: T[] = []
    for (const href of hrefs) {
      if (out.length >= limit) break
      const entry = byHref.get(href)
      if (!entry || seen.has(href)) continue
      seen.add(href)
      out.push(entry)
    }
    return out
  }

  const starred = pick(favorites, Number.POSITIVE_INFINITY)
  return { starred, recent: pick(recent, Math.max(0, recentLimit)) }
}
