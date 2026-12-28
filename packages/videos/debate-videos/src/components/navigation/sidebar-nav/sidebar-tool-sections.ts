/**
 * @fileoverview The Research tool section rendered in the videos sidebar
 * underneath the Debates node, plus the former Debates rows that now live
 * inside Debates ({@link VIDEOS_SECTION_DEBATE_LINKS}). Researchers and the
 * Research Workspace / Teamwork row (which also holds the former Prep
 * Workspace's tabs and the former Coaching page's tabs) sit under
 * Research. Forums leads the Learning pinned rows. The merged Debates section
 * leads with Round Videos, then the Debates tools (Live Debate, Practice,
 * Tournaments, Rankings). Topics opens from the Practice Debates Topics tab.
 * Hall of Fame is videos-page only (format cards /
 * quick links), not a sidebar row.
 * Prediction Markets left the Debates tree for the tournaments toolbar and a
 * Teamwork Coaching tab; `/practice/predictions` remains an alias of
 * Teamwork so the page keeps the tool sidebar. Practice covers the Practice
 * page at `/practice/debates` (Practice — Group Lessons, Practice Partners,
 * Practice Round Simulator, Practice vs AI, Word-Count Speeches, AI Judge
 * Decision, Forums — plus Online Challenges, Practice Drills, Practice
 * Partners, Topic Sign-ups, Judge Sign-ups and Topics);
 * `/practice/versus-ai` is an alias of that row.
 * Mirrors the entries of the app's `/tools` catalog (`app/tools/tool-groups.ts`),
 * regrouped into the headings the sidebar shows and trimmed to the label,
 * href and icon the tree needs — the sidebar lives in this package, which
 * cannot import app-local modules, so the links are restated here rather
 * than derived.
 *
 * @module components/sidebar-nav/sidebar-tool-sections
 */

import {
  Award,
  BookOpen,
  Bot,
  Clapperboard,
  FileText,
  Flower2,
  FolderOpen,
  Library,
  Medal,
  MessageSquare,
  Presentation,
  Rss,
  Scale,
  Search,
  Share2,
  Sparkles,
  Trophy,
  type LucideIcon,
} from "lucide-react";

export interface SidebarToolLink {
  /** In-app path this entry links to. */
  href: string;
  title: string;
  /**
   * The row's glyph. A Lucide component rather than one of the imported
   * images in `@debate-ai/icons/app-icons`, and required rather than
   * optional, so every row in the tool tree draws with `currentColor` and
   * therefore picks up the one icon color `TreeItem` sets. An image icon
   * would render at its own baked-in colors next to them; see `TreeItem`'s
   * `TREE_ITEM_ICON_CLASS`.
   */
  icon: LucideIcon;
  /**
   * Other routes that belong to this row, each counted with the pages below
   * it: they light the row up, open its section and keep the sidebar mounted.
   * Used when one row stands for a page that absorbed another, like News,
   * whose single threads still live under `/practice/forums`.
   */
  aliases?: readonly string[];
  /**
   * Match only the exact route (and its aliases), not the pages below it.
   * A row whose descendants are other pages with rows of their own uses this
   * so those pages do not light it up.
   */
  exact?: boolean;
  /**
   * Force a full page load (for `/docs` and `/journal` destinations that
   * render outside the app shell).
   */
  reloadDocument?: boolean;
}

export interface SidebarToolSection {
  /** Stable id, used to key the section's expanded state. */
  id: string;
  title: string;
  /**
   * The section's flagship tool. The heading itself no longer links anywhere
   * — it only toggles the section (see `ToolNavTree`) — so this is here for
   * `sidebar-routes`, which folds it into the set of paths that get the tool
   * sidebar. The same href is always listed in `tools` as well.
   */
  href: string;
  icon: LucideIcon;
  tools: SidebarToolLink[];
}

/**
 * The tools catalog. The sidebar tree no longer restates the app dock as an
 * "Apps" node, so this is here for the dock's own Settings menu (the app's
 * `dock-menu-sections`) and for `sidebar-routes`, which folds it into the set
 * of paths that get the tool sidebar. It is deliberately *not* one of the
 * {@link APP_DOCK_LINKS} below: the app dock carries no Tools icon, because
 * holding the dock to four destinations is what lets its sidebar-hosted
 * instance fit inside this column.
 */
export const TOOLS_ROOT_HREF = "/tools";

/**
 * Mirrors `CategoryDock`'s `NAV_ITEMS` (the app dock icons shown at the top
 * of this sidebar via `dockSlot`) — restated here for the same reason as
 * `SIDEBAR_TOOL_SECTIONS` above. The tree used to render these as an "Apps"
 * node: the dock's own four icons, spelled out again as text directly beneath
 * the dock. They remain the source for the dock's Settings menu, which is the
 * one menu a phone has on every route, and for `sidebar-routes`.
 * Practice debates live in the Debates sidebar section, not the dock.
 */
export const APP_DOCK_LINKS: SidebarToolLink[] = [
  { href: "/videos", title: "Videos", icon: Clapperboard },
  { href: "/research/cards", title: "Shared", icon: Share2 },
  { href: "/debate", title: "Debate", icon: MessageSquare },
  { href: "/research/docs", title: "Research", icon: FileText },
];

/**
 * Id of the Research section — the one section the `/research/cards` sidebar keeps
 * (`AppSidebarShell`), where the column is the document tree plus the research
 * tools and nothing else. Named rather than spelled inline at the call site so
 * renaming the section below can't silently empty that sidebar.
 */
export const RESEARCH_SECTION_ID = "research";

/**
 * Former id of the Debates / Coaching section. That section merged into
 * Debates; the constant remains so remembered expansion state and older
 * callers that named it do not break.
 */
export const PRACTICE_DEBATES_SECTION_ID = "coaching";

/**
 * Former Debates tool rows, now listed under the Debates section after Round
 * Videos. Kept as its own list so the Debates tree, icon rail, dock menu and
 * route map all share one source.
 */
export const VIDEOS_SECTION_DEBATE_LINKS: readonly SidebarToolLink[] = [
  // Live flow workspace (FIAT). Same destination as the dock's Debate icon;
  // listed here so the Debates tree reaches it without opening the dock.
  { href: "/debate", title: "Live Debate", icon: MessageSquare },
  // Guided Public Forum flow sheet for lay judges and debaters (`@debate-ai/flow2`).
  { href: "/flow2", title: "Flow2", icon: Flower2 },
  // Online Challenges, Practice Drills, Practice Partners, Topic Sign-ups,
  // Judge Sign-ups and Topics, one tabbed page, merged with Practice vs AI
  // into this one row. Their old addresses redirect to its tabs, so those
  // prefixes are this row's too. `/practice/versus-ai` keeps its own page,
  // reached from the Practice debates page's header link, and lights this
  // row up. `/topics` is the Topics tab's standalone page; the older
  // `/practice/statistics` and `/research/topics` addresses redirect there.
  {
    href: "/practice/debates",
    title: "Practice",
    icon: Award,
    aliases: [
      "/practice/challenges",
      "/practice/drills",
      "/practice/partners",
      "/practice/versus-ai",
      "/topics",
      "/practice/statistics",
      "/research/topics",
    ],
  },
  // Tournaments is this app's own view (live Tabroom plus the tournaments
  // hosted here). The framed beta.tabroom.com page (`/practice/tabroom`) is
  // still routed but deliberately has no sidebar row.
  { href: "/tournament", title: "Tournaments", icon: Trophy },
  // Team and school standings, then debate-wide data (the former Inference
  // section). Prediction Markets is reached from the tournaments toolbar and
  // Teamwork Coaching tab, not as its own Debates row.
  { href: "/rank", title: "Rankings", icon: Medal },
];

export const SIDEBAR_TOOL_SECTIONS: SidebarToolSection[] = [
  {
    // Build evidence, manage cards, coordinate research work, and prepare
    // files with a team.
    id: "research",
    title: "Research",
    href: "/research",
    icon: Library,
    tools: [
      // Personal files workspace (My Outlines → My Personal Documents expanded
      // on arrival), listed first so the rail sits it directly below Rank.
      // Topic Starters stays reachable from the cards workspace
      // tree and FeaturesPanel (`/vcx27`), not as a main-sidebar Research row.
      { href: "/reason-editor", title: "My Outlines", icon: FolderOpen },
      // The quick-search research agents (research chat and the document
      // editor), opened inside this sidebar rather than taking over the
      // screen like the `/research/docs` dock destination does.
      { href: "/research/agents", title: "Researchers", icon: Bot },
      // Team Research's tabs (Topic Coverage, Prep Room, Review Queue, Task
      // Inbox, Contributions, Brainstorm, Debater Level), the former Prep
      // Workspace's (Pre-Round Briefings, Scout-to-Strategy, Opponent Team
      // Profiles, Judge Profiles), and the former Coaching page's tabs (AI
      // Coach Mode, Coaching Programs, Team Calendar, Coach Materials,
      // Prediction Markets, Laptop-less Debating, Debate Institute, plus the
      // Coach Workspace hub) are tabs of this page; `/research/team`,
      // `/practice/level`, `/practice/prep`, the four old prep routes, and
      // `/coaching` redirect to them.
      {
        href: "/research",
        title: "Teamwork",
        icon: Search,
        aliases: [
          "/research/team",
          "/research/market",
          "/practice/level",
          "/practice/prep",
          "/practice/briefings",
          "/practice/strategy",
          "/practice/opponents",
          "/practice/judges",
          "/coaching",
          "/practice/prep-notes",
          "/practice/predictions",
        ],
      },
      { href: "/research/cards", title: "Shared Cites", icon: Search },
    ],
  },
];

/**
 * User-facing title of the Learning sidebar section. The section id stays
 * `learning` ({@link LEARNING_SECTION_ID} in `sidebar-rail-sections`); only
 * this label is shown in the tree, icon rail, dock menu, and footer.
 */
export const LEARNING_SECTION_TITLE = "Learn";

/**
 * Pinned at the top of the sidebar's Learning section, above the rest of the
 * docs tree. Learning is that docs tree (`DocsNavTree`, and the `/docs` portal
 * that replaces it on `/docs`), not one of {@link SIDEBAR_TOOL_SECTIONS}, so
 * these rows live here only as the list those two trees render first. Both
 * trees leave the docs tree's own `/docs` page out: that landing page stays at
 * `/docs`, and the sidebar does not list it.
 *
 * Forums leads the section, then Lectures (the lecture library at `/lectures`:
 * General, Strategy, Topics & ideas), kept out of the Videos node so Learning
 * is the place to start studying.
 */
export const LEARNING_LINKS: readonly SidebarToolLink[] = [
  { href: "/lectures", title: "Lectures", icon: Presentation },
  // The community's news feed and forums, one tabbed page. Forum threads
  // keep their `/practice/forums/<id>` addresses, so that prefix is this
  // row's too. Label is Forums; the route stays `/news`.
  { href: "/news", title: "Forums", icon: Rss, aliases: ["/practice/forums"] },
  { href: "/practice/features", title: "Homepage", icon: Sparkles },
];

/**
 * Formats & Rules and the Glossary: two separate reading pages that sit inside
 * the docs tree's "Learn to Debate" folder (its `meta.json` lists them),
 * rather than being pinned above the tree. The tree is fetched at runtime, so
 * the surfaces that cannot render it (the icon rail's flyout, the dock's
 * Learning menu on a phone) list these two directly. Both are MDX under
 * `/docs`, so `sidebar-routes` leaves them out of the tool sidebar.
 */
export const REFERENCE_DOC_LINKS: readonly SidebarToolLink[] = [
  {
    href: "/docs/debate-basics/formats-rules",
    title: "Formats & Rules",
    icon: Scale,
    aliases: ["/practice/rules"],
    reloadDocument: true,
  },
  {
    href: "/docs/debate-basics/glossary",
    title: "Glossary",
    icon: BookOpen,
    aliases: ["/practice/glossary"],
    reloadDocument: true,
  },
];

/** Every Learning destination, pinned or in the "Argument Overviews" folder. */
export const ALL_LEARNING_LINKS: readonly SidebarToolLink[] = [...LEARNING_LINKS, ...REFERENCE_DOC_LINKS];

/** Route fields {@link matchesLearningLink} / active matching need — icon-agnostic. */
export type SidebarLinkMatch = Pick<SidebarToolLink, "href" | "aliases" | "exact">;

/** True when `pathname` is one of `link`'s destinations, or a page under it. */
export function matchesLearningLink(
  pathname: string | null | undefined,
  link: SidebarLinkMatch,
): boolean {
  if (!pathname) return false;
  return [link.href, ...(link.aliases ?? [])].some(
    (href) => pathname === href || (!link.exact && pathname.startsWith(`${href}/`)),
  );
}
