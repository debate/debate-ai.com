/**
 * @fileoverview The app icon rail's destinations as plain data.
 *
 * The half-collapsed site chrome (`SidebarIconRail`) is a narrow column of
 * the ten main Debate + Research apps — one square icon and short label per
 * destination — not the three section headings with flyouts. Learn destinations
 * (Forums, Lectures, the docs hub) stay out of this list: they live in the
 * expanded tree and, on `/docs`, in the separate fdocs column beside the rail.
 *
 * {@link getSidebarRailSections} remains for callers that still need the
 * section grouping (expanded tree parity, path → section matching).
 *
 * @module components/sidebar-nav/sidebar-rail-sections
 */

import { BookOpen, Clapperboard, type LucideIcon } from "lucide-react";
import { isTopicStarterDocsPath } from "./sidebar-routes";
import {
  VIDEOS_SECTION_ID,
  VIDEOS_SECTION_TITLE,
  sidebarSectionForPath,
} from "./sidebar-active-section";
import {
  ALL_LEARNING_LINKS,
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

/** Id of the Learning section — the docs tree is not one of the tool sections. */
export const LEARNING_SECTION_ID = "learning";

/** The help docs' landing page; `/docs` renders outside the app layout. */
export const RAIL_DOCS_HOME_HREF = "/docs";

/** One row of a rail flyout (section mode) or a labelled app link. */
export interface SidebarRailLink extends SidebarToolLink {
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

/** Group id for separators on the half-collapsed rail (Debate vs Research). */
export type SidebarRailAppGroup = "debate" | "research";

/** One squircle on the half-collapsed main-apps rail. */
export interface SidebarRailApp extends SidebarRailLink {
  /**
   * Compact label under the icon. Kept short so the rail stays a narrow
   * column; {@link title} remains the accessible name and tooltip heading.
   */
  shortTitle: string;
  /** One-line blurb shown with the title in the hover preview tooltip. */
  description: string;
  /** Debate vs Research — drives the separator between stacks. */
  group: SidebarRailAppGroup;
}

/** Short labels and hover blurbs keyed by destination href for the ten apps. */
const RAIL_APP_META: Readonly<
  Record<string, { shortTitle: string; description: string }>
> = {
  "/videos/rounds": {
    shortTitle: "Watch",
    description: "Round videos from every format in one listing.",
  },
  "/debate": {
    shortTitle: "Live",
    description: "Live flow workspace for in-round flowing and FIAT.",
  },
  "/practice/debates": {
    shortTitle: "Practice",
    description: "Drills, challenges, partners, and practice vs AI.",
  },
  "/tournament": {
    shortTitle: "Tourneys",
    description: "Live Tabroom and tournaments hosted here.",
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
    shortTitle: "Files",
    description: "Personal outlines and files in the Debate Editor.",
  },
  "/topics": {
    shortTitle: "Topics",
    description: "Topic areas, statistics, and season overviews.",
  },
};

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
 * The ten Debate + Research apps for the half-collapsed icon rail, in the
 * same order the expanded tree lists them. Learn / fdocs destinations are
 * intentionally omitted.
 */
export function getSidebarRailApps(): SidebarRailApp[] {
  const research =
    SIDEBAR_TOOL_SECTIONS.find((section) => section.id === "research")?.tools ?? [];
  const debateCount = videoLinks().length;
  return [...videoLinks(), ...research].map((link, index) => {
    const meta = RAIL_APP_META[link.href];
    return {
      ...link,
      shortTitle: meta?.shortTitle ?? link.title,
      description: meta?.description ?? link.title,
      group: (index < debateCount ? "debate" : "research") as SidebarRailAppGroup,
    };
  });
}

/** The ten apps split into Debate then Research stacks (for rail separators). */
export function getSidebarRailAppGroups(): {
  id: SidebarRailAppGroup;
  apps: SidebarRailApp[];
}[] {
  const apps = getSidebarRailApps();
  return [
    { id: "debate", apps: apps.filter((app) => app.group === "debate") },
    { id: "research", apps: apps.filter((app) => app.group === "research") },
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
  "mock_trial",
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
    pathname === RAIL_DOCS_HOME_HREF ||
    pathname.startsWith(`${RAIL_DOCS_HOME_HREF}/`) ||
    ALL_LEARNING_LINKS.some((link) => matchesLearningLink(pathname, link));
  if (learning) return LEARNING_SECTION_ID;
  return sidebarSectionForPath(pathname);
}
