/**
 * @fileoverview Starring tools from the Ctrl/Cmd-K palette.
 *
 * Before this, a tool could only be starred from its own page's header
 * (`ToolPageHeader` → `FavoriteToolButton`), so the tools whose pages skip that
 * header on purpose — `/rank`, `/news`, `/research`, `/reason-editor`,
 * `/research/docs`, `/research/agents`, `/research/market` — could never become
 * a favorite. The
 * palette lists every catalog tool, so it is the one place every tool can be
 * starred: a star on each tool row, and Ctrl/Cmd-D (the browser's own
 * "bookmark this page" chord) for the selected row.
 *
 * The helpers here are pure, so the row-value parsing and the shortcut test
 * are covered without rendering cmdk.
 *
 * @module components/layout/command-palette/palette-favorites
 */

import { isValidToolHref, MAX_FAVORITE_TOOLS } from "@debate-ai/round"

/**
 * The catalog hrefs a favorite can hold. A tool whose href carries a query
 * (`/research?section=programs`) can't be saved — `isValidToolHref`, which the
 * `/api/settings` `favoriteTools` field also enforces, takes plain paths only —
 * so its row gets no star rather than a star that does nothing.
 */
export function starrableToolHrefs(hrefs: Iterable<string>): ReadonlySet<string> {
  const out = new Set<string>()
  for (const href of hrefs) if (isValidToolHref(href)) out.add(href)
  return out
}

/**
 * The tool href behind a palette row's cmdk value, or `null` when the row is
 * not a starrable tool (a saved-work item, a file, a video, a Go to
 * destination outside the catalog).
 *
 * Search results use the href itself as the value; browse rows prefix it with
 * their group (`fav-/research`, `recent-/rank`, `Research-/research/docs`), so
 * the href is whatever follows the first `-/`.
 */
export function toolHrefFromPaletteValue(value: string, starrable: ReadonlySet<string>): string | null {
  if (starrable.has(value)) return value
  const at = value.indexOf("-/")
  if (at <= 0) return null
  const href = value.slice(at + 1)
  return starrable.has(href) ? href : null
}

/** Ctrl-D (Cmd-D on a Mac) with no other modifier: star or unstar the selected tool. */
export function isFavoriteShortcut(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "d"
}

/** What a star toggle will do, given the current list. */
export type FavoriteToggleOutcome = "added" | "removed" | "full"

/** Whether toggling `href` adds it, removes it, or is refused because the list is at {@link MAX_FAVORITE_TOOLS}. */
export function favoriteToggleOutcome(favorites: readonly string[], href: string): FavoriteToggleOutcome {
  if (favorites.includes(href)) return "removed"
  return favorites.length >= MAX_FAVORITE_TOOLS ? "full" : "added"
}

/** The polite live-region message read after a toggle, so a keyboard user hears what Ctrl/Cmd-D did. */
export function favoriteToggleMessage(label: string, outcome: FavoriteToggleOutcome): string {
  if (outcome === "added") return `Added ${label} to favorites`
  if (outcome === "removed") return `Removed ${label} from favorites`
  return `Favorites are full (${MAX_FAVORITE_TOOLS} tools). Unstar one to add ${label}.`
}
