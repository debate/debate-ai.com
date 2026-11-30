/**
 * @fileoverview The Research / Debates tool sections rendered
 * in the videos sidebar underneath the "Videos" node. Research Agents, the
 * Research Workspace (which also holds the former Prep Workspace's tabs), the
 * Coach Workspace and News & Forums sit under Research; Debates (formerly Coaching, and the former Inference
 * section's rankings, statistics and prediction markets) has one "Practice
 * versus AI" row for the Practice debates page, which merged Online Challenges,
 * Practice Drills and Practice Partners into one tabbed page at
 * `/practice/debates`; Practice vs AI (`/practice/versus-ai`) is an alias of
 * that row and is linked from the page's header. Mirrors the entries of
 * the app's `/tools` catalog (`app/tools/tool-groups.ts`), regrouped into the
 * two headings the sidebar shows and trimmed to the label, href and icon
 * the tree needs — the sidebar lives in this package, which cannot import
 * app-local modules, so the links are restated here rather than derived.
 *
 * @module components/sidebar-nav/sidebar-tool-sections
 */

import {
  Award,
  BarChart3,
  BookOpen,
  Bot,
  Clapperboard,
  FileText,
  GraduationCap,
  Library,
  Medal,
  MessageSquare,
  Presentation,
  Rss,
  Scale,
  Search,
  Share2,
  Sparkles,
  Swords,
  Trophy,
  Coins,
  type LucideIcon,
} from "lucide-react";

export interface SidebarToolLink {
  /** In-app path this entry links to. */
  href: string;
  title: string;
  /**
   * The row's glyph. A Lucide component rather than one of the imported
   * images in `ui/icons`, and required rather than optional, so every row in
   * the tool tree draws with `currentColor` and therefore picks up the one
   * icon color `TreeItem` sets. An image icon would render at its own
   * baked-in colors next to them; see `TreeItem`'s `TREE_ITEM_ICON_CLASS`.
   */
  icon: LucideIcon;
  /**
   * Other routes that belong to this row, each counted with the pages below
   * it: they light the row up, open its section and keep the sidebar mounted.
   * Used when one row stands for a page that absorbed another, like News &
   * Forums, whose single threads still live under `/practice/forums`.
   */
  aliases?: readonly string[];
  /**
   * Match only the exact route (and its aliases), not the pages below it.
   * For a row like Introduction (`/docs`), whose descendants are other docs
   * pages with rows of their own.
   */
  exact?: boolean;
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
 * holding the dock to five destinations is what lets its sidebar-hosted
 * instance fit inside this column.
 */
export const TOOLS_ROOT_HREF = "/tools";

/**
 * Mirrors `CategoryDock`'s `NAV_ITEMS` (the app dock icons shown at the top
 * of this sidebar via `dockSlot`) — restated here for the same reason as
 * `SIDEBAR_TOOL_SECTIONS` above. The tree used to render these as an "Apps"
 * node: the dock's own five icons, spelled out again as text directly beneath
 * the dock. They remain the source for the dock's Settings menu, which is the
 * one menu a phone has on every route, and for `sidebar-routes`.
 */
export const APP_DOCK_LINKS: SidebarToolLink[] = [
  { href: "/videos", title: "Videos", icon: Clapperboard },
  { href: "/research/cards", title: "Shared", icon: Share2 },
  { href: "/debate", title: "Debate", icon: MessageSquare },
  { href: "/practice/debates", title: "Practice debates", icon: Swords },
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
 * Id of the Practice Debates section (formerly Coaching): the Practice Debates
 * page (Online Challenges, Practice Drills and Practice Partners) and
 * Tournaments.
 */
export const PRACTICE_DEBATES_SECTION_ID = "coaching";

export const SIDEBAR_TOOL_SECTIONS: SidebarToolSection[] = [
  {
    // Build evidence, manage cards, coordinate research work, and prepare
    // files with a team.
    id: "research",
    title: "Research",
    href: "/research",
    icon: Library,
    tools: [
      // The quick-search research agents (research chat and the document
      // editor), opened inside this sidebar rather than taking over the
      // screen like the `/research/docs` dock destination does.
      { href: "/research/agents", title: "Research Agents", icon: Bot },
      // Team Research's tabs (Topic Coverage, Prep Room, Review Queue, Task
      // Inbox, Contributions, Brainstorm, Debater Level) and the former Prep
      // Workspace's (Pre-Round Briefings, Scout-to-Strategy, Opponent Team
      // Profiles, Judge Profiles) are tabs of this page; `/research/team`,
      // `/practice/level`, `/practice/prep` and the four old prep routes
      // redirect to them.
      {
        href: "/research",
        title: "Research Workspace",
        icon: Search,
        aliases: [
          "/research/team",
          "/practice/level",
          "/practice/prep",
          "/practice/briefings",
          "/practice/strategy",
          "/practice/opponents",
          "/practice/judges",
        ],
      },
      { href: "/research/cards", title: "Shared Cites", icon: Search },
      // Coach Workspace, AI Coach Mode, Coaching Programs, Team Calendar, Coach
      // Materials and the Laptop-less Debating guide, one tab each. The old
      // `/practice/prep-notes` address redirects to the Coach Workspace's Prep
      // stage, which holds the Prep Notes panel.
      { href: "/coaching", title: "Coach Workspace", icon: Presentation, aliases: ["/practice/prep-notes"] },
      // The community's news feed and forums, one tabbed page. Forum threads
      // keep their `/practice/forums/<id>` addresses, so that prefix is this
      // row's too.
      { href: "/news", title: "News & Forums", icon: Rss, aliases: ["/practice/forums"] },
    ],
  },
  {
    // Debating other people (and the AI) and drilling for it, plus
    // instruction, feedback, structured development plans and longitudinal
    // improvement analysis. Was "Coaching"; the id stays so a remembered
    // expanded state survives the rename.
    id: PRACTICE_DEBATES_SECTION_ID,
    title: "Debates",
    href: "/practice/debates",
    icon: GraduationCap,
    tools: [
      // Tournaments is this app's own view (live Tabroom plus the tournaments
      // hosted here), first in Coaching. The framed beta.tabroom.com page
      // (`/practice/tabroom`) is still routed but deliberately has no sidebar row.
      { href: "/tournament", title: "Tournaments", icon: Trophy },
      // Online Challenges, Practice Drills and Practice Partners, one tabbed
      // page, merged with Practice vs AI into this one row. Their old
      // addresses redirect to its tabs, so those prefixes are this row's too.
      // `/practice/versus-ai` keeps its own page, reached from the Practice
      // debates page's header link, and lights this row up.
      {
        href: "/practice/debates",
        title: "Practice versus AI",
        icon: Award,
        aliases: ["/practice/challenges", "/practice/drills", "/practice/partners", "/practice/versus-ai"],
      },
      // Coach Workspace and News & Forums moved to Research (#2080); a merge
      // once brought their rows back here too, listing each twice.
      // Team and school standings, then debate-wide data and prediction
      // markets (the former Inference section).
      { href: "/rank", title: "Team & School Rank", icon: Medal },
      { href: "/practice/statistics", title: "Topics & Statistics", icon: BarChart3 },
      { href: "/practice/predictions", title: "Prediction Markets", icon: Coins },
    ],
  },
];

/**
 * Pinned at the top of the sidebar's Learning section, above the rest of the
 * docs tree: Introduction (the docs' landing page, `/docs`), then Overview
 * Home. Learning is that docs tree (`DocsNavTree`, and the `/docs` portal that
 * replaces it on `/docs`), not one of {@link SIDEBAR_TOOL_SECTIONS}, so these
 * rows live here only as the list those two trees render first. Both trees
 * leave the docs tree's own `/docs` page out, so Introduction is listed once.
 *
 * Introduction matches `/docs` exactly: the pages below it have their own
 * rows. It is the help site rather than a tool-sidebar route, so
 * `sidebar-routes` and the footer leave it out.
 */
export const LEARNING_LINKS: readonly SidebarToolLink[] = [
  { href: "/docs", title: "Introduction", icon: BookOpen, exact: true },
  { href: "/practice/features", title: "Overview Home", icon: Sparkles },
];

/**
 * Formats & Rules and the Glossary: two separate reading pages that sit inside
 * the docs tree's "Argument Overviews" folder (its `meta.json` links to them),
 * rather than being pinned above the tree. The tree is fetched at runtime, so
 * the surfaces that cannot render it (the icon rail's flyout, the dock's
 * Learning menu on a phone) list these two directly, and `sidebar-routes`
 * keeps both pages inside the tool sidebar.
 */
export const REFERENCE_DOC_LINKS: readonly SidebarToolLink[] = [
  { href: "/practice/rules", title: "Formats & Rules", icon: Scale },
  { href: "/practice/glossary", title: "Glossary", icon: BookOpen },
];

/** Every Learning destination, pinned or in the "Argument Overviews" folder. */
export const ALL_LEARNING_LINKS: readonly SidebarToolLink[] = [...LEARNING_LINKS, ...REFERENCE_DOC_LINKS];

/** True when `pathname` is one of `link`'s destinations, or a page under it. */
export function matchesLearningLink(
  pathname: string | null | undefined,
  link: SidebarToolLink,
): boolean {
  if (!pathname) return false;
  return [link.href, ...(link.aliases ?? [])].some(
    (href) => pathname === href || (!link.exact && pathname.startsWith(`${href}/`)),
  );
}
