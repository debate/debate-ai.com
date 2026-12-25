/**
 * @fileoverview Which routes get the tool sidebar — the `ToolNavTree` above
 * plus the app dock hosted at the top of the same column — derived straight
 * from the link data the tree itself renders so the two can never drift.
 *
 * Lives in this package, next to that data, rather than in the app: the app's
 * `lib/sidebar-routes.ts` is a thin re-export, and keeping the predicates
 * here is what makes them testable (`apps/*` is outside the Vitest projects
 * glob, `packages/*` is not).
 *
 * @module components/sidebar-nav/sidebar-routes
 */

import {
  APP_DOCK_LINKS,
  ALL_LEARNING_LINKS,
  SIDEBAR_TOOL_SECTIONS,
  TOOLS_ROOT_HREF,
  VIDEOS_SECTION_DEBATE_LINKS,
} from "./sidebar-tool-sections";
import { isVideoRoundPath } from "../../../lib/video-topic-path";

/**
 * Routes that get the sidebar without being one of the tree's own links.
 *
 * `/practice/features` is the catalog of every surface in the app, reached from the
 * footer and from the dock's Site Links menu. It used to render as a bare
 * full-page panel with a "Back" pill of its own, which read as leaving the
 * app — so it is wrapped in the same sidebar as everything else it links to,
 * and the sidebar is how you leave it.
 *
 * `/` is that same catalog page: the app's homepage (`app/page.tsx`) re-exports
 * `debate-webview`'s features page, so opening the site landed on the one page
 * with no sidebar at all — the nav disappeared on the reader's very first
 * click, on the page whose whole job is to link to everything the nav reaches.
 * It is listed here for the same reason as `/practice/features`, and the two
 * hrefs match exactly rather than by prefix: `matchesToolSidebarHref` compares
 * `pathname` against `` `${href}/` `` for nested routes, so an `href` of `/`
 * would ask whether every path starts with `//` and match nothing beyond the
 * root itself. That is what we want — every other route is already covered by
 * a longer entry in this set or the tree sections above.
 *
 * `/teams/<team>` and `/schools/<school>` are the profile pages opened from
 * the Team Rankings table (`/rank`, itself a tree destination). They used to
 * render bare, with only a "← Team Rankings" text link back — landing on one
 * from anywhere else in the app dropped the nav entirely. Team profiles now
 * live at `@<team>` handles (`/@harker-lin-lee`); both spellings are covered —
 * see {@link isTeamProfilePath}.
 *
 * `/legal` covers the Terms of Service (`/legal/terms`) and Privacy Policy
 * (`/legal/privacy`) pages, and `/about` the About page. Same reasoning: a
 * page reachable from the footer on every other route otherwise loses the nav
 * the moment you open it.
 *
 * `/reason-editor` is Debate Editor. It used to reach this set as a
 * Research row ("Reason Editor"), but the editor is a top-level workspace
 * reached from the app itself, not a research tool, and the row in the column
 * duplicated the dock above it. It is listed here instead so the route keeps
 * what the row was really there for: the generic sidebar, whose REASON docs
 * panels (`showsReasonDocsPanels`, in the app) *are* the editor's desktop file
 * navigation. `/doc`, the sibling "Debate Docs" row, needs no entry here — it is
 * a dock destination, so {@link APP_DOCK_LINKS} already covers it, and
 * {@link OWN_SIDEBAR_DOCK_HREFS} is what actually hosts its sidebar.
 *
 * `/admin` is the staff dashboard, reached from the Settings menu's Admin row
 * (shown only to admins and moderators). It rendered bare — no dock, no
 * sidebar, and a page that scrolled differently from everything else — so it
 * gets the generic sidebar like the other destinations.
 *
 * `/settings` is the settings page. It is edge to edge with a settings
 * navigation of its own, and used to render with no app sidebar at all, which
 * took the account menu (user, Settings, hide-sidebar button) pinned at the
 * foot of that sidebar off the screen the moment Settings was opened. It gets
 * the generic sidebar so the account row stays where it is on every other view.
 */
export const EXTRA_SIDEBAR_HREFS: readonly string[] = [
  "/",
  "/practice/features",
  "/teams",
  "/schools",
  "/legal",
  "/about",
  "/reason-editor",
  "/admin",
  "/settings",
];

/** Every destination the tool sidebar links to, deduplicated. */
export const TOOL_SIDEBAR_HREFS: ReadonlySet<string> = new Set<string>([
  TOOLS_ROOT_HREF,
  ...EXTRA_SIDEBAR_HREFS,
  ...APP_DOCK_LINKS.map((link) => link.href),
  ...VIDEOS_SECTION_DEBATE_LINKS.flatMap((tool) => [tool.href, ...(tool.aliases ?? [])]),
  ...SIDEBAR_TOOL_SECTIONS.flatMap((section) => [
    section.href,
    ...section.tools.flatMap((tool) => [tool.href, ...(tool.aliases ?? [])]),
  ]),
  // `/docs` (and `/journal`, `/blog`) use the docs layout, not the tool sidebar — keep
  // only in-app Learning rows (Glossary, Lectures, Homepage).
  ...ALL_LEARNING_LINKS.filter(
    (link) =>
      !link.exact &&
      !link.reloadDocument &&
      !link.href.startsWith("/docs") &&
      link.href !== "/journal" &&
      !link.href.startsWith("/journal/") &&
      link.href !== "/blog" &&
      !link.href.startsWith("/blog/"),
  ).flatMap((link) => [link.href, ...(link.aliases ?? [])]),
]);

/**
 * Destinations that the tool tree links to but that render their own
 * full-height workspace chrome — a sidebar of their own, and a top bar above
 * it — so the generic sidebar lands beside that as a second nav column.
 *
 * `/debate` is the flow workspace: it owns the whole viewport, with its own
 * flows/rounds/tools sidebar, and wrapping it in the tool tree left the page
 * showing two side-by-side sidebars, the tree's and its own. It keeps the
 * app dock, just the floating instance rather than one hosted in a column
 * that is no longer there (see {@link hasEmbeddedDock}).
 */
export const OWN_LAYOUT_SIDEBAR_HREFS: readonly string[] = ["/debate"];

/**
 * The same opt-out, for a workspace that hosts the app dock *inside* its own
 * sidebar rather than leaving it to float: no generic sidebar, and no
 * floating dock either, since a dock is already on screen.
 *
 * `/doc` is the research agent (quick search's REASON workspace). Its sidebar —
 * the files tree and the "Open Tabs" list — is the research agent's own, with
 * the app dock hosted at the top of it, instead of the app's generic tool
 * sidebar. The sidebar button in the dock's mobile toolbar opens that sidebar
 * there too (see `OPEN_OWN_SIDEBAR_EVENT`).
 *
 * `/research/docs` is where that workspace is served now. Leaving it off this
 * list wrapped it in the generic sidebar too, so the page showed two sidebars
 * side by side, each with its own dock.
 */
export const OWN_SIDEBAR_DOCK_HREFS: readonly string[] = ["/doc", "/research/docs"];

/**
 * Routes that render the video library page (`LecturesPage`), which draws
 * its own full sidebar, dock included: the round archive under `/videos`,
 * the lecture library under `/lectures`, and the Topics page (`/topics`),
 * which Practice's Topics tab opens. (The glossary used to be here too; it is its own page,
 * `/practice/glossary`, now.)
 */
export const VIDEO_LIBRARY_HREFS: readonly string[] = [
  "/videos",
  "/lectures",
  "/practice/rankings",
  "/topics",
  // Older Topics & Statistics addresses still render the same library page.
  "/practice/statistics",
];

/**
 * True on any {@link VIDEO_LIBRARY_HREFS} route or a page below one, and on a
 * round's short `/<topic code>/<tournament>/<round>/<teams>` address, which is
 * the same watch page as its `/videos/…` one.
 */
export function isVideoLibraryPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return VIDEO_LIBRARY_HREFS.some((href) => isAtOrUnder(pathname, href)) || isVideoRoundPath(pathname);
}

/** True when `pathname` is `href` or a page below it. */
function isAtOrUnder(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * True on {@link OWN_SIDEBAR_DOCK_HREFS} and anything nested under one — the
 * routes whose own sidebar hosts the dock.
 */
export function hostsOwnSidebarDock(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return OWN_SIDEBAR_DOCK_HREFS.some((href) => isAtOrUnder(pathname, href));
}

/**
 * True on {@link OWN_LAYOUT_SIDEBAR_HREFS} and
 * {@link OWN_SIDEBAR_DOCK_HREFS}, and on anything nested under one
 * (`/debate/<tournament>`), matched the same prefix
 * way as {@link matchesToolSidebarHref}. Whether the floating dock stands in
 * for the column that is skipped is the one thing the two lists differ on —
 * see {@link hasEmbeddedDock}.
 */
export function ownsItsLayout(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  if (hostsOwnSidebarDock(pathname)) return true;
  return OWN_LAYOUT_SIDEBAR_HREFS.some((href) => isAtOrUnder(pathname, href));
}

/** True on a team profile's `@<handle>` address, e.g. `/@harker-lin-lee`. */
export function isTeamProfilePath(pathname: string | null | undefined): boolean {
  return pathname != null && pathname.startsWith("/@");
}

/**
 * True when `pathname` is one of the sidebar's destinations or sits beneath
 * one.
 *
 * The prefix half matters: a nested route under a tree entry (`/research/cards/awards`
 * under `/research/cards`, a document route under `/doc`) is the same destination one
 * level down, and matching exact paths only left those pages with the app
 * dock's fixed top-left instance floating over their content instead of a
 * dock inside a sidebar — over a Debate Editor, in the `/doc` and
 * `/reason-editor` subtrees. The trailing `/` in the comparison keeps `/docs`
 * from matching `/doc`.
 */
export function matchesToolSidebarHref(pathname: string): boolean {
  if (TOOL_SIDEBAR_HREFS.has(pathname)) return true;
  if (isTopicStarterDocsPath(pathname)) return true;
  // Team profiles live at `/@<handle>`, which no tree entry names —
  // the set only carries the old `/teams` root they moved from.
  if (isTeamProfilePath(pathname)) return true;
  for (const href of TOOL_SIDEBAR_HREFS) {
    if (pathname.startsWith(`${href}/`)) return true;
  }
  return false;
}

/**
 * A Topic Starter's `/<topic code>/...` address (`/vcx27/neg/cp/x`, and the
 * old `/docs/vcx27/...` it 308s from) — Debate Editor, served at the same page
 * as `/reason-editor`, so it gets the same generic sidebar. Only a first
 * segment shaped like a topic code counts, and not a round's short address
 * under one (`/vcx27/shirley/octofinals/kansas-ss-harvard-ab`, see
 * `isVideoRoundPath`); the rest of `/docs` is the help docs. Mirrors `TOPIC_CODE_SOURCE` in `@debate-ai/reason-docs`'
 * `lib/reason-docs/topic-doc-paths` (which depends on this package, not the
 * other way round); a test there keeps the two agreeing.
 */
const TOPIC_STARTER_DOCS_PATH = /^(?:\/docs)?\/(?:vcx19\d{2}|ld[a-z]19\d{2}|(?:vcx|ndt|bq)\d{2}|(?:ld|pf)[a-z]\d{2}|(?:ld|pf)\d{2}[a-z])(?:\/|$)/;

export function isTopicStarterDocsPath(pathname: string): boolean {
  return TOPIC_STARTER_DOCS_PATH.test(pathname) && !isVideoRoundPath(pathname);
}

/**
 * True on the video library routes ({@link VIDEO_LIBRARY_HREFS}, which render
 * their own full sidebar, dock included) and
 * on every page the tool-nav tree links to (which the app's
 * `AppSidebarShell` wraps in the generic sidebar) — i.e. every route with a
 * sidebar-hosted dock already on screen, so `CategoryDock`'s fixed top-left/
 * bottom instance should stay hidden rather than show twice.
 */
export function hasEmbeddedDock(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  // A route that hosts the dock in its own sidebar already has one on
  // screen — the floating instance would be the second.
  if (hostsOwnSidebarDock(pathname)) return true;
  // Every other route that owns its layout has no sidebar column to host a
  // dock, so the floating one is the only dock it gets — suppressing it there
  // would leave the page with no way back into the app.
  if (ownsItsLayout(pathname)) return false;
  return isVideoLibraryPath(pathname) || matchesToolSidebarHref(pathname);
}

/**
 * True only for the generic tool pages — not the video library routes, which already
 * renders its own sidebar and would otherwise get two.
 */
export function isGenericToolSidebarRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  if (isVideoLibraryPath(pathname)) return false;
  if (ownsItsLayout(pathname)) return false;
  return matchesToolSidebarHref(pathname);
}
