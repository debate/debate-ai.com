/**
 * @fileoverview The Debates portion of the sidebar tree — the destinations
 * under its Debates heading (Round Videos and Greatest of All-Time). The
 * former Debates tool rows (Tournaments, Practice vs AI, rankings, …) follow
 * those library rows in the same section
 * ({@link VIDEOS_SECTION_DEBATE_LINKS} in `sidebar-tool-sections`). Strategy
 * Lectures lives under Learning (`LEARNING_LINKS`); {@link VIDEO_STRATEGY_LECTURES_LINK}
 * remains for the lectures page tiles and route metadata.
 *
 * Three surfaces render these links and used to each restate them: the
 * sidebar tree (`VideoSidebarTree`), the mobile quick-link tiles
 * (`QuickLinksGrid`, which adds a logo and gradient per id), and — since the
 * sidebar itself is `md+` only — the app dock's Settings menu, the one menu
 * a phone has on every route. Deriving all three from this list is what
 * keeps a link that exists in the sidebar from going missing on mobile.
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

/** Round Videos — the round videos of every format combined (no per-format
 *  split), with the lecture library's Formats section (Worlds, NSDA Speech,
 *  Demo Debates, Open Public, Parli …) listed on its page. First child
 *  under Debates (the merged Videos+Debates section). The per-format
 *  pages (`/videos/college`, `/videos/policy`, `/videos/ld`, `/videos/pf`) and
 *  bare `/videos` still render; the page links to them from its format badges. */
export const VIDEO_ROUNDS_LINK: SidebarVideoLink = {
  id: "rounds",
  href: "/videos/rounds",
  title: "Round Videos",
  glyph: Clapperboard,
  exactCount: true,
};

/** Strategy Lectures — the lecture library without its Formats section
 *  (General, Strategy, Topics & ideas). Its id stays `lectures`, the
 *  key the page and the per-category counts already use. */
export const VIDEO_STRATEGY_LECTURES_LINK: SidebarVideoLink = {
  id: "lectures",
  href: "/lectures",
  title: "Strategy Lectures",
  glyph: Presentation,
};

/** The Greatest of All-Time collection, a peer of the two destinations above. */
export const VIDEO_GOAT_LINK: SidebarVideoLink = {
  id: "topPicks",
  href: "/videos/goat",
  title: "Greatest of All-Time",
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

/** The World Schools, Congressional, Speech and Mock Trial collections. They
 *  are not sidebar destinations: they show only as the row of cards above the
 *  search box on the All Videos page, so they stay out of
 *  {@link SIDEBAR_VIDEO_LINKS} (and with it the mobile tiles and the dock's
 *  menu, which both derive from that list). */
export const VIDEO_ALL_VIDEOS_FILTER_LINKS: SidebarVideoLink[] = [
  { id: "wsd", href: "/videos/wsd", title: "Worlds", glyph: Globe },
  { id: "acc", href: "/videos/acc", title: "Atlantic", glyph: Users },
  { id: "parli", href: "/videos/parli", title: "Parliamentary", glyph: Landmark },
  { id: "congress", href: "/videos/congress", title: "Congress", glyph: Vote },
  { id: "speech", href: "/videos/speech", title: "Speech", glyph: Mic },
  { id: "mock_trial", href: "/videos/mock_trial", title: "Mock Trial", glyph: Scale },
];

/** The collections shown as cards above the search box on College Team
 *  Debates: the ACC tournament's rounds are college rounds filed under ACC,
 *  and Parli (parliamentary debate) sits next to it. */
export const VIDEO_COLLEGE_FILTER_LINKS: SidebarVideoLink[] = VIDEO_ALL_VIDEOS_FILTER_LINKS.filter(
  (link) => link.id === "acc" || link.id === "parli",
);

/** Topics & Statistics also appears under Debates via the former Debates
 *  rows in `sidebar-tool-sections`. Kept here so quick-link tiles can still
 *  filter the reference pair out. */
export const VIDEO_REFERENCE_LINKS: SidebarVideoLink[] = [
  { id: "statistics", href: "/topics", title: "Topics & Statistics", glyph: BarChart3 },
];

/** Every library destination the Debates section lists before the former
 *  Debates rows, in tree order. */
export const SIDEBAR_VIDEO_LINKS: SidebarVideoLink[] = [
  VIDEO_ROUNDS_LINK,
  VIDEO_GOAT_LINK,
];

/**
 * Library destinations the lectures-page quick-link tiles still show, including
 * Strategy Lectures (which the sidebar tree moved under Learning).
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
