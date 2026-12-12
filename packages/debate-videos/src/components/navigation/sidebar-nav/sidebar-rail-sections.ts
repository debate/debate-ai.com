/**
 * @fileoverview The top-level sections of the sidebar as plain data, for the
 * icon rail (`SidebarIconRail`): one square icon per section, each opening a
 * flyout of that section's links.
 *
 * Nothing here restates a link. Debates reads the same
 * `sidebar-video-links` the tree's Debates node renders, every tool section
 * is {@link SIDEBAR_TOOL_SECTIONS} itself (so a section added, renamed or
 * reordered there shows up in the rail with no change here), and Learning is
 * {@link ALL_LEARNING_LINKS} plus the link to the docs home, whose page tree the
 * expanded sidebar fetches (`DocsNavTree`) and the flyout does not.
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
  VIDEO_GOAT_LINK,
  VIDEO_ROUNDS_LINK,
  type SidebarVideoLink,
} from "./sidebar-video-links";

/** Id of the Learning section — the docs tree is not one of the tool sections. */
export const LEARNING_SECTION_ID = "learning";

/** The help docs' landing page; `/docs` renders outside the app layout. */
export const RAIL_DOCS_HOME_HREF = "/docs";

/** One row of a rail flyout. */
export interface SidebarRailLink extends SidebarToolLink {
  /** Open with a full page load (`/docs` is outside the app's own layout). */
  reloadDocument?: boolean;
}

/** One icon of the rail and the links its flyout lists. */
export interface SidebarRailSection {
  id: string;
  title: string;
  icon: LucideIcon;
  links: SidebarRailLink[];
}

/** The rows under the sidebar tree's Debates node, in the same order. */
function videoLinks(): SidebarRailLink[] {
  const link = (
    { href, title, glyph }: SidebarVideoLink,
    aliases?: string[],
  ): SidebarRailLink => ({ href, title, icon: glyph, aliases });
  return [
    link(VIDEO_ROUNDS_LINK),
    link(VIDEO_GOAT_LINK),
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
