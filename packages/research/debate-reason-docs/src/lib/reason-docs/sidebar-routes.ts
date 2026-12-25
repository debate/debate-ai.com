/**
 * @fileoverview Which routes carry the REASON docs panels, and which of them
 * open the panels as a column inside the page instead of in the app sidebar.
 *
 * The Files / Topics / Tabs panels used to ride in every sidebar, `/videos`
 * included. That put a document tree above the video library's own nav, where
 * it has nothing to do with the page: on `/videos` the sidebar should be the
 * videos. The panels now show only where the documents are the point —
 * `/research/cards`, the dock's "Shared" destination, and `/reason-editor`, whose
 * desktop file navigation *is* this sidebar (the editor route has no `<aside>`
 * of its own; see `AppSidebarShell`). A personal file's address
 * (`/<username>/<path>`) opens the same editor, so it keeps the panels too.
 *
 * Prefix-matched, so a page one level down (`/research/cards/library`) is the same
 * destination and keeps the panels. Kept next to `route-selection.ts` — the
 * other pure module the docs sidebar is built on — so it can be unit-tested
 * without rendering the sidebar.
 *
 * @module lib/reason-docs/sidebar-routes
 */

import { isPersonalDocPath } from "./personal-doc-paths"
import { REASON_EDITOR_ROUTE } from "./route-selection"
import { isTopicDocsPath } from "./topic-doc-paths"

/** The dock's "Shared" destination — the cards subtree. */
export const CARDS_ROUTE = "/research/cards"

/** Cite permalinks (`/cite/Brooks23nytimes`) — same workspace as Shared Cites. */
export const CITE_ROUTE = "/cite"

/** The route subtrees whose sidebar shows the docs panels, in sidebar order. */
export const REASON_DOCS_SIDEBAR_ROOTS: readonly string[] = [
  CARDS_ROUTE,
  CITE_ROUTE,
  REASON_EDITOR_ROUTE,
]

/**
 * Normalizes a pathname for prefix matching: a query string, a hash and a
 * trailing slash are ignored, so the dock's own `/research/cards?...` and `/research/cards/`
 * forms resolve the same as `/research/cards` — the dock hops by `history.pushState`,
 * so this reads whatever it last wrote.
 */
function normalize(pathname: string): string {
  const withoutQuery = pathname.split("?")[0]?.split("#")[0] ?? ""
  return withoutQuery.replace(/\/+$/, "") || "/"
}

/** True when `normalized` is `root` or a page below it. */
function isUnder(normalized: string, root: string): boolean {
  return normalized === root || normalized.startsWith(`${root}/`)
}

/** True when `pathname` sits in one of {@link REASON_DOCS_SIDEBAR_ROOTS}. */
export function showsReasonDocsPanels(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  const normalized = normalize(pathname)
  // A topic starter's `/<topic code>/...` or a personal file's
  // `/<username>/<path>` address is the editor too.
  return (
    REASON_DOCS_SIDEBAR_ROOTS.some((root) => isUnder(normalized, root)) ||
    isTopicDocsPath(normalized) ||
    isPersonalDocPath(normalized)
  )
}

/**
 * True in the `/research/cards` subtree (Shared Cites / Research Workspace)
 * or on a `/cite/{slug}` permalink for the same workspace.
 * Nested cards tools still open the app sidebar on arrival
 * (`AppSidebarShell`); cite search itself (`isCiteSearchPath`) already draws
 * a results column, so that page keeps the icon rail and leaves the wide
 * column hidden. The docs panels still stack above the library tree when
 * that column is on screen. `/reason-editor` still replaces the tree with
 * the panels alone.
 */
export function isCardsWorkspacePath(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  const normalized = normalize(pathname)
  return isUnder(normalized, CARDS_ROUTE) || isUnder(normalized, CITE_ROUTE)
}

/**
 * True on the cite-search screens: `/research/cards` itself (query and hash
 * included) and `/cite/{slug}` permalinks, which mount the same workspace.
 * Nested `/research/cards/…` tools are a different page: they have no
 * results sidebar of their own, so they keep the app's wide column.
 */
export function isCiteSearchPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  const normalized = normalize(pathname)
  return normalized === CARDS_ROUTE || isUnder(normalized, CITE_ROUTE)
}
