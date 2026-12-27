/**
 * @fileoverview The app icon rail's destinations as plain data.
 *
 * The half-collapsed site chrome (`SidebarIconRail`) is a narrow column of
 * the main Debate, Research, and Learn apps — one square icon and short label
 * per destination — not the three section headings with flyouts. Learn apps
 * (Forums, Lectures, AI Journal, Docs) sit in a third stack after Research.
 * On `/docs`, the separate fdocs column beside the rail still carries the
 * full docs tree.
 *
 * Rail squircles prefer colored `@debate-ai/icons/app-icons` assets (same set
 * as the Videos / QwkSearch dock icons) when one maps to the destination; the
 * expanded tree keeps its Lucide glyphs. {@link getSidebarRailSections}
 * remains for callers that still need the section grouping (expanded tree
 * parity, path → section matching).
 *
 * @module components/sidebar-nav/sidebar-rail-sections
 */

import { BookOpen, Clapperboard, Sparkles, type LucideIcon } from "lucide-react";
import {
  IconBook,
  IconCollectiveMind,
  IconDoc,
  IconFlowFlower,
  IconLeaderboard,
  IconLectures,
  IconRead,
  IconRoundsYoutube,
  IconTools,
  IconTrophy,
  IconVsAi,
} from "@debate-ai/icons/app-icons";
import { isTopicStarterDocsPath } from "./sidebar-routes";
import {
  VIDEOS_SECTION_ID,
  VIDEOS_SECTION_TITLE,
  sidebarSectionForPath,
} from "./sidebar-active-section";
import {
  ALL_LEARNING_LINKS,
  LEARNING_LINKS,
  LEARNING_SECTION_TITLE,
  SIDEBAR_TOOL_SECTIONS,
  VIDEOS_SECTION_DEBATE_LINKS,
  matchesLearningLink,
  type SidebarToolLink,
} from "./sidebar-tool-sections";
import {
  VIDEO_ROUNDS_LINK,
  type SidebarVideoLink,
} from "./sidebar-video-links";
import { isToolActive } from "./ToolNavTree";
import type { SidebarIcon } from "./icon-kind";

/** Id of the Learning section — the docs tree is not one of the tool sections. */
export const LEARNING_SECTION_ID = "learning";

/**
 * Where the Docs / Learn to Debate rail item opens: the help site's features
 * index. `/docs` itself has no landing page (the Introduction lives at
 * `/docs/features`), and `/docs/debate-basics` is a folder with no index, so
 * both of those addresses 404. `/docs/features` still renders outside the app
 * layout, so the rail follows it with a full page load.
 */
export const RAIL_DOCS_HOME_HREF = "/docs/features";

/**
 * Help-docs path prefix used for active state and Learning section matching.
 * Broader than {@link RAIL_DOCS_HOME_HREF} so any `/docs/…` help page (not
 * topic-starter editor URLs) still lights Docs / Learning.
 */
export const RAIL_DOCS_ROUTE_PREFIX = "/docs";

/** AI Journal home — same URL as `JOURNAL_HOME_URL` in `DocsNavTree`. */
export const RAIL_JOURNAL_HOME_HREF = "/journal";

/** One row of a rail flyout (section mode) or a labelled app link. */
export interface SidebarRailLink extends Omit<SidebarToolLink, "icon"> {
  icon: SidebarIcon;
  /** Open with a full page load (`/docs` is outside the app's own layout). */
  reloadDocument?: boolean;
}

/** One icon of the section rail and the links its flyout lists. */
export interface SidebarRailSection {
  id: string;
  title: string;
  icon: LucideIcon;
  links: SidebarRailLink[];
}

/** Group id for Debate / Research / Learn stacks on the half-collapsed rail. */
export type SidebarRailAppGroup = "debate" | "research" | "learn";

/** One squircle on the half-collapsed main-apps rail. */
export interface SidebarRailApp extends SidebarRailLink {
  /**
   * Compact label under the icon. Kept short so the rail stays a narrow
   * column; {@link title} remains the accessible name and tooltip heading.
   */
  shortTitle: string;
  /**
   * Draw {@link shortTitle} a step smaller than the other rail labels
   * and give it a slightly wider box. Tournament is long enough that
   * the default `text-sm` / `4.5rem` pair would clip the word on the
   * 77px rail.
   */
  compactLabel?: boolean;
  /** One-line blurb shown with the title in the hover preview tooltip. */
  description: string;
  /** Debate / Research / Learn stack this app belongs to. */
  group: SidebarRailAppGroup;
}

/**
 * Colored Debate app icons for rail destinations that have one. Mirrors the
 * dock's Videos (`IconRoundsYoutube`), Debate (`IconFlowFlower`), Shared
 * (`IconCollectiveMind`), and QwkSearch (`IconDoc`) assets, plus the lectures
 * / rankings / practice tiles elsewhere in the product. Destinations without
 * a colored asset keep the Lucide glyph from the tool tree.
 */
const RAIL_COLORED_ICONS: Readonly<Partial<Record<string, SidebarIcon>>> = {
  "/videos/rounds": IconRoundsYoutube,
  "/debate": IconFlowFlower,
  "/practice/debates": IconVsAi,
  "/tournament": IconTrophy,
  "/rank": IconLeaderboard,
  "/research/agents": IconDoc,
  "/research": IconTools,
  "/research/cards": IconCollectiveMind,
  "/reason-editor": IconRead,
  "/lectures": IconLectures,
  // Journal keeps Lucide Sparkles — no journal-specific colored asset.
  [RAIL_DOCS_HOME_HREF]: IconBook,
};

/** Short labels and hover blurbs keyed by destination href for the rail apps. */
const RAIL_APP_META: Readonly<
  Record<
    string,
    { shortTitle: string; description: string; compactLabel?: boolean }
  >
> = {
  "/videos/rounds": {
    shortTitle: "Watch",
    description: "Round videos from every format in one listing.",
  },
  "/debate": {
    shortTitle: "Round",
    description: "Live flow workspace for in-round flowing and FIAT.",
  },
  "/flow2": {
    shortTitle: "Flow2",
    description: "Guided Public Forum flow sheet for judges and debaters.",
  },
  "/practice/debates": {
    shortTitle: "Practice",
    description: "Drills, challenges, partners, and practice vs AI.",
  },
  "/tournament": {
    shortTitle: "Tournament",
    description: "Live Tabroom and tournaments hosted here.",
    compactLabel: true,
  },
  "/rank": {
    shortTitle: "Rank",
    description: "Team and school standings across debate formats.",
  },
  "/research/agents": {
    shortTitle: "Agents",
    description: "Quick-search research agents and document chat.",
  },
  "/research": {
    shortTitle: "Team",
    description: "Team prep, coaching tabs, and research collaboration.",
  },
  "/research/cards": {
    shortTitle: "Cites",
    description: "Crowdsourced shared cites and card library.",
  },
  "/reason-editor": {
    shortTitle: "Outlines",
    description: "Personal outlines and files in the Debate Editor.",
  },
  "/news": {
    shortTitle: "Forums",
    description: "Community forums and the news stream.",
  },
  "/lectures": {
    shortTitle: "Lectures",
    description: "Strategy, topics, and introductory lectures.",
  },
  [RAIL_JOURNAL_HOME_HREF]: {
    shortTitle: "Journal",
    description: "Essays and critiques from the Debate AI journal.",
  },
  [RAIL_DOCS_HOME_HREF]: {
    shortTitle: "Docs",
    description: "Product guides, debate basics, and help.",
  },
};

/**
 * Learn destinations on the half-collapsed rail: Forums and Lectures from the
 * pinned Learning rows, AI Journal at `/journal` (footer / homepage label for
 * the journal surface), and Docs at `/docs/features` (the features index).
 */
function learnRailLinks(): SidebarRailLink[] {
  const lectures = LEARNING_LINKS.find((link) => link.href === "/lectures")!;
  const forums = LEARNING_LINKS.find((link) => link.href === "/news")!;
  return [
    lectures,
    forums,
    {
      href: RAIL_JOURNAL_HOME_HREF,
      title: "AI Journal",
      icon: Sparkles,
      reloadDocument: true,
    },
    {
      href: RAIL_DOCS_HOME_HREF,
      title: "Learn to Debate",
      icon: BookOpen,
      reloadDocument: true,
    },
  ];
}

/** The rows under the sidebar tree's Debates node, in the same order. */
function videoLinks(): SidebarRailLink[] {
  const link = (
    { href, title, glyph }: SidebarVideoLink,
    aliases?: string[],
  ): SidebarRailLink => ({ href, title, icon: glyph, aliases });
  return [
    link(VIDEO_ROUNDS_LINK),
    ...VIDEOS_SECTION_DEBATE_LINKS,
  ];
}

function toRailApp(link: SidebarRailLink, group: SidebarRailAppGroup): SidebarRailApp {
  const meta = RAIL_APP_META[link.href];
  const colored = RAIL_COLORED_ICONS[link.href];
  return {
    ...link,
    icon: colored ?? link.icon,
    shortTitle: meta?.shortTitle ?? link.title,
    compactLabel: meta?.compactLabel,
    description: meta?.description ?? link.title,
    group,
  };
}

/**
 * Every top-level section, in the order the expanded sidebar shows them:
 * Debates, the tool sections, then Learning.
 */
export function getSidebarRailSections(): SidebarRailSection[] {
  return [
    { id: VIDEOS_SECTION_ID, title: VIDEOS_SECTION_TITLE, icon: Clapperboard, links: videoLinks() },
    ...SIDEBAR_TOOL_SECTIONS.map((section) => ({
      id: section.id,
      title: section.title,
      icon: section.icon,
      links: section.tools,
    })),
    {
      id: LEARNING_SECTION_ID,
      title: LEARNING_SECTION_TITLE,
      icon: BookOpen,
      links: [
        ...ALL_LEARNING_LINKS,
        { href: RAIL_DOCS_HOME_HREF, title: "Documentation", icon: BookOpen, reloadDocument: true },
      ],
    },
  ];
}

/**
 * Debate, Research, and Learn apps for the half-collapsed icon rail, in the
 * same order the expanded tree lists Debate + Research, then the Learn stack.
 */
export function getSidebarRailApps(): SidebarRailApp[] {
  const research =
    SIDEBAR_TOOL_SECTIONS.find((section) => section.id === "research")?.tools ?? [];
  return [
    ...videoLinks().map((link) => toRailApp(link, "debate")),
    ...research.map((link) => toRailApp(link, "research")),
    ...learnRailLinks().map((link) => toRailApp(link, "learn")),
  ];
}

/** Debate, Research, then Learn stacks on the half-collapsed rail. */
export function getSidebarRailAppGroups(): {
  id: SidebarRailAppGroup;
  apps: SidebarRailApp[];
}[] {
  const apps = getSidebarRailApps();
  return [
    { id: "debate", apps: apps.filter((app) => app.group === "debate") },
    { id: "research", apps: apps.filter((app) => app.group === "research") },
    { id: "learn", apps: apps.filter((app) => app.group === "learn") },
  ];
}

/**
 * Lecture-library Formats keys under `/lectures` that belong to Round Videos
 * (Videos), not Lectures (Learning). Kept as path segments so the
 * rail can decide without loading category labels.
 */
const LECTURE_FORMATS_PATH_KEYS = new Set([
  "wsd",
  "demo_debates",
  "open_public",
  "congress",
  "speech",
  "open_super_debates",
  "parli",
  "acc",
]);

/** True when `pathname` is a Formats-section page still listed under `/lectures`. */
function isLectureFormatsPath(pathname: string): boolean {
  if (!pathname.startsWith("/lectures/")) return false;
  const key = pathname.slice("/lectures/".length).split("/")[0]?.toLowerCase();
  return !!key && LECTURE_FORMATS_PATH_KEYS.has(key);
}

/**
 * Whether a rail app should show as the current page. Learn destinations use
 * prefix matching (with Formats `/lectures/…` and topic-starter `/docs/…`
 * carved out); Debate + Research keep {@link isToolActive}.
 */
export function isSidebarRailAppActive(
  app: SidebarRailApp,
  pathname: string | null,
  search: string | null = null,
): boolean {
  if (!pathname) return false;
  if (app.group !== "learn") return isToolActive(app, pathname, search);

  if (app.href === "/lectures") {
    if (isLectureFormatsPath(pathname)) return false;
    return pathname === "/lectures" || pathname.startsWith("/lectures/");
  }
  if (app.href === RAIL_JOURNAL_HOME_HREF) {
    return (
      pathname === RAIL_JOURNAL_HOME_HREF ||
      pathname.startsWith(`${RAIL_JOURNAL_HOME_HREF}/`)
    );
  }
  if (app.href === RAIL_DOCS_HOME_HREF) {
    if (isTopicStarterDocsPath(pathname)) return false;
    return (
      pathname === RAIL_DOCS_ROUTE_PREFIX ||
      pathname.startsWith(`${RAIL_DOCS_ROUTE_PREFIX}/`)
    );
  }
  // Forums and any other Learn link: match href + aliases under the path.
  return matchesLearningLink(pathname, app);
}

/**
 * The rail section holding `pathname`, or `null` when it is in none (the
 * editor, the flow workspace). Follows the sidebar tree's own matching, plus
 * Learning, which the tree handles inside `DocsNavTree`.
 */
export function railSectionForPath(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  // A topic starter's `/docs/<topic>/...` address is the editor, not the help docs.
  if (isTopicStarterDocsPath(pathname)) return null;
  // Formats categories under `/lectures` stay Debates (Round Videos), even
  // though Lectures — also under `/lectures` — is a Learning row.
  if (isLectureFormatsPath(pathname)) return VIDEOS_SECTION_ID;
  const learning =
    pathname === RAIL_DOCS_ROUTE_PREFIX ||
    pathname.startsWith(`${RAIL_DOCS_ROUTE_PREFIX}/`) ||
    pathname === RAIL_JOURNAL_HOME_HREF ||
    pathname.startsWith(`${RAIL_JOURNAL_HOME_HREF}/`) ||
    ALL_LEARNING_LINKS.some((link) => matchesLearningLink(pathname, link));
  if (learning) return LEARNING_SECTION_ID;
  return sidebarSectionForPath(pathname);
}
