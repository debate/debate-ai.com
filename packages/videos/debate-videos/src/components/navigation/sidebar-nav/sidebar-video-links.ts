/**
 * @fileoverview The Debates portion of the sidebar tree — the destinations
 * under its Debates heading (Watch Debates). The former Debates tool rows
 * (Practice, Tournaments, rankings, …) follow those library rows in the same
 * section ({@link VIDEOS_SECTION_DEBATE_LINKS} in `sidebar-tool-sections`).
 * Lectures lives under Learning (`LEARNING_LINKS`);
 * {@link VIDEO_STRATEGY_LECTURES_LINK} remains for the lectures page tiles
 * and route metadata. Hall of Fame (`{@link VIDEO_GOAT_LINK}`) is not a
 * sidebar row — it appears on the videos page format cards and quick-link
 * tiles only; `/videos/goat` still resolves.
 *
 * Three surfaces render {@link SIDEBAR_VIDEO_LINKS} and used to each restate
 * them: the sidebar tree (`VideoSidebarTree`), the mobile quick-link tiles
 * (`QuickLinksGrid`, which adds a logo and gradient per id), and — since the
 * sidebar itself is `md+` only — the app dock's Settings menu, the one menu
 * a phone has on every route. Deriving those from this list is what keeps a
 * link that exists in the sidebar from going missing on mobile. Hall of Fame
 * is listed only in {@link VIDEO_LIBRARY_QUICK_LINKS} so the tiles keep it
 * without putting it back in the tree, rail, dock menu, or footer.
 *
 * `id` is the key the video pages already use for `activeId` and for the
 * per-category counts from `/api/videos/meta`, so it doubles as the join key
 * for `QuickLinksGrid`'s per-tile styling.
 *
 * @module components/sidebar-nav/sidebar-video-links
 */

import {
  BarChart3,
  Clapperboard,
  Globe,
  Heart,
  History,
  Landmark,
  Mic,
  Presentation,
  Scale,
  Star,
  Users,
  Vote,
  Zap,
  type LucideIcon,
} from "lucide-react";

export interface SidebarVideoLink {
  /** Quick-link id — the `activeId` / counts key for this destination. */
  id: string;
  href: string;
  title: string;
  /**
   * The row's Lucide glyph. Every surface that lists these links draws it —
   * the sidebar tree, the dock's nav menu, and the quick-link tiles that have
   * no artwork of their own — so a link never shows up icon-less on one of
   * them. Named `glyph` to match `QuickLinksGrid`'s own field of that name.
   */
  glyph: LucideIcon;
  /**
   * Show this destination's total unabbreviated. Thousands are shortened to
   * `1.4k` elsewhere to keep a count from crowding out its title; the
   * round archive's total is its headline number.
   */
  exactCount?: boolean;
}

/** Watch Debates — the round videos of every format combined (no per-format
 *  split), with the lecture library's Formats section (Worlds, Congress,
 *  Demo Debates, Open Public, Parli …) listed on its page. First child
 *  under Debates (the merged Videos+Debates section). The per-format
 *  pages (`/videos/college`, `/videos/policy`, `/videos/ld`, `/videos/pf`) and
 *  bare `/videos` still render; the page links to them from its format badges. */
export const VIDEO_ROUNDS_LINK: SidebarVideoLink = {
  id: "rounds",
  href: "/videos/rounds",
  title: "Watch Debates",
  glyph: Clapperboard,
  exactCount: true,
};

/** Lectures — the lecture library without its Formats section (General,
 *  Strategy, Topics & ideas). Its id stays `lectures`, the key the page and
 *  the per-category counts already use. */
export const VIDEO_STRATEGY_LECTURES_LINK: SidebarVideoLink = {
  id: "lectures",
  href: "/lectures",
  title: "Lectures",
  glyph: Presentation,
};

/** The Hall of Fame collection (formerly Greatest of All-Time). Not a sidebar
 *  row — shown on the videos page format cards and {@link VIDEO_LIBRARY_QUICK_LINKS}
 *  tiles; `/videos/goat` remains the route. */
export const VIDEO_GOAT_LINK: SidebarVideoLink = {
  id: "topPicks",
  href: "/videos/goat",
  title: "Hall of Fame",
  glyph: Star,
};

/** The viewer's own library: My Playlists and Watch History. These are not
 *  sidebar destinations — they live beside the library search bar
 *  (`LibraryToolbarControls`) — so they stay out of
 *  {@link SIDEBAR_VIDEO_LINKS} (and with it the mobile tiles and the dock's
 *  menu). Kept here for route metadata and tests that name the destinations. */
export const VIDEO_LIBRARY_LINKS: SidebarVideoLink[] = [
  { id: "favorites", href: "/videos/favorites", title: "My Playlists", glyph: Heart },
  { id: "history", href: "/videos/history", title: "Watch History", glyph: History },
];

/** The World Schools, Congressional, Speech, Mock Trial and Extemp round
 *  collections. They are not sidebar destinations: they show only in the
 *  Formats section / collection bar on Watch Debates and All Videos, so they
 *  stay out of {@link SIDEBAR_VIDEO_LINKS} (and with it the mobile tiles and
 *  the dock's menu, which both derive from that list). */
export const VIDEO_ALL_VIDEOS_FILTER_LINKS: SidebarVideoLink[] = [
  { id: "wsd", href: "/videos/wsd", title: "Worlds", glyph: Globe },
  { id: "acc", href: "/videos/acc", title: "Atlantic", glyph: Users },
  { id: "parli", href: "/videos/parli", title: "Parliamentary", glyph: Landmark },
  { id: "congress", href: "/videos/congress", title: "Congress", glyph: Vote },
  { id: "speech", href: "/videos/speech", title: "Speech", glyph: Mic },
  { id: "mock_trial", href: "/videos/mock_trial", title: "Mock Trial", glyph: Scale },
  { id: "extemp", href: "/videos/extemp", title: "Extemp rounds", glyph: Zap },
];

/** The collections shown as cards above the search box on College Team
 *  Debates: the ACC tournament's rounds are college rounds filed under ACC,
 *  and Parli (parliamentary debate) sits next to it. */
export const VIDEO_COLLEGE_FILTER_LINKS: SidebarVideoLink[] = VIDEO_ALL_VIDEOS_FILTER_LINKS.filter(
  (link) => link.id === "acc" || link.id === "parli",
);

/** Topics is a Practice Debates tab and still lives at `/topics`. Kept here
 *  so quick-link tiles can still filter the reference pair out. */
export const VIDEO_REFERENCE_LINKS: SidebarVideoLink[] = [
  { id: "statistics", href: "/topics", title: "Topics", glyph: BarChart3 },
];

/** Every library destination the Debates section lists before the former
 *  Debates rows, in tree order. Hall of Fame stays off this list so the
 *  sidebar tree, icon rail, dock menu and footer do not show it. */
export const SIDEBAR_VIDEO_LINKS: SidebarVideoLink[] = [
  VIDEO_ROUNDS_LINK,
];

/**
 * Library destinations the lectures-page quick-link tiles still show, including
 * Lectures (which the sidebar tree moved under Learning).
 */
export const VIDEO_LIBRARY_QUICK_LINKS: SidebarVideoLink[] = [
  VIDEO_ROUNDS_LINK,
  VIDEO_STRATEGY_LECTURES_LINK,
  VIDEO_GOAT_LINK,
];

/** Lookup by {@link SidebarVideoLink.id}, for surfaces that carry their own
 *  per-id extras (tile artwork, tree icons) and only need href + title. */
export const SIDEBAR_VIDEO_LINKS_BY_ID: Record<string, SidebarVideoLink> =
  Object.fromEntries(SIDEBAR_VIDEO_LINKS.map((link) => [link.id, link]));
