/**
 * @fileoverview Which sidebar section holds a given route.
 *
 * The tree's sections expand independently and all start open, so this is no
 * longer what decides which single section is visible — it is what a
 * navigation *re-opens*: following a link into a section you had collapsed
 * expands that section again rather than leaving you on a page whose nav is
 * shut. Nothing else collapses.
 *
 * @module components/sidebar-nav/sidebar-active-section
 */

import {
  SIDEBAR_TOOL_SECTIONS,
  VIDEOS_SECTION_DEBATE_LINKS,
} from "./sidebar-tool-sections";

/** Id of the tree's Debates node — library rows plus the former Debates
 *  tools. Stable for route→section mapping; the user-facing title is
 *  {@link VIDEOS_SECTION_TITLE}. */
export const VIDEOS_SECTION_ID = "videos";

/** User-facing title of the merged Videos+Debates sidebar section. */
export const VIDEOS_SECTION_TITLE = "Debates";

/** Matches a route against a link, counting nested paths as that link's. */
function matchesHref(href: string, pathname: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** One candidate destination and the section it opens. */
interface SectionHref {
  sectionId: string;
  href: string;
}

/**
 * Every route the tree covers, in tie-break order: Debates first (including
 * the former Debates tools), then the tool sections. Order only decides
 * ties — a longer match always wins, so `/videos/pf` resolves to the video
 * library rather than to a tool that happens to sit at `/videos`.
 *
 * The app dock's destinations used to be listed here too, for an "Apps" node
 * the tree no longer renders. Dropping them is what lets `/practice/versus-ai`
 * open the Debates section that lists it ("Practice") instead of a
 * section with no links left to show. `/doc` ("Debate Docs") lost its row
 * the same way and lands in the no-section case. `/debate` is claimed again
 * as Debate Round under Debates. My Outlines re-lists `/reason-editor` under
 * Research, so that path resolves here again.
 */
const SECTION_HREFS: SectionHref[] = [
  { sectionId: VIDEOS_SECTION_ID, href: "/videos" },
  // Formats-section lecture categories under `/lectures` still belong to
  // Round Videos (Debates). Strategy Lectures itself is a Learning row, so
  // `railSectionForPath` / `DocsNavTree` claim `/lectures` before this map.
  { sectionId: VIDEOS_SECTION_ID, href: "/lectures" },
  ...VIDEOS_SECTION_DEBATE_LINKS.flatMap((tool) =>
    [tool.href, ...(tool.aliases ?? [])].map((href) => ({
      sectionId: VIDEOS_SECTION_ID,
      href,
    })),
  ),
  ...SIDEBAR_TOOL_SECTIONS.flatMap((section) =>
    section.tools.flatMap((tool) =>
      [tool.href, ...(tool.aliases ?? [])].map((href) => ({ sectionId: section.id, href })),
    ),
  ),
];

/**
 * Returns the id of the sidebar section a route belongs to, or `null` when it
 * belongs to none — a dock destination in no tool section (e.g. `/tools`,
 * `/doc`) lands there, and the tree simply opens nothing.
 *
 * The longest matching link wins, so a tool nested under another entry
 * (`/practice/setup` under `/practice`) opens the section that
 * actually lists it.
 *
 * @param pathname - The current route.
 * @returns The section id, or `null` for a route outside the tree.
 */
export function sidebarSectionForPath(pathname: string | null | undefined): string | null {
  if (!pathname) return null;

  let bestSectionId: string | null = null;
  let bestLength = -1;
  for (const { sectionId, href } of SECTION_HREFS) {
    if (href.length > bestLength && matchesHref(href, pathname)) {
      bestSectionId = sectionId;
      bestLength = href.length;
    }
  }
  return bestSectionId;
}
