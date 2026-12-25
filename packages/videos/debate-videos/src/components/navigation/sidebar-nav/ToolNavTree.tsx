/**
 * @fileoverview The Research portion of the videos sidebar — the h1
 * section that follows Debates in the tree — factored out of
 * `VideoSidebarTree` so it can also render on the non-video tool pages those
 * sections link to (`/coaching`, `/research`, `/practice`, etc.) — those
 * pages otherwise render no sidebar at all once you navigate off `/videos`,
 * which reads as the sidebar disappearing. `AppSidebarShell` (app-local)
 * mounts this on every page whose path matches one of the links below so the
 * nav stays visible everywhere it points to, not just on `/videos`.
 *
 * There is no "Apps" node above the sections any more: it was the app dock's
 * own five icons spelled out as text immediately below the dock, so the
 * column said everything twice. The dock is still right there, and its
 * Settings menu still carries the same list for phones.
 *
 * Debates rows live under the Debates heading (`VIDEOS_SECTION_DEBATE_LINKS`);
 * statistics and rankings ride there too. This tree only renders
 * {@link SIDEBAR_TOOL_SECTIONS} (Research).
 *
 * Each section heading is a grouping rather than a destination: it renders
 * without an `href`, so clicking it does nothing but toggle the section. Its
 * flagship tool is still reachable — it is also listed as the first link
 * inside the section.
 *
 * Every section starts expanded and they collapse independently: opening one
 * no longer closes the others. The tree is the only nav on the tool pages, and
 * an accordion meant that reaching a tool in another section was always two
 * clicks (open the section, then the link) with the list you were reading
 * disappearing in between. Collapsing is still per-section and sticky for the
 * session, so anyone who wants a short column can still have one.
 *
 * `sectionIds` narrows the tree to named sections: the `/research/cards` sidebar is
 * the document panels plus the Research tools, so it asks for that one
 * section rather than the whole nav (see the app's `AppSidebarShell`).
 *
 * @module components/sidebar-nav/ToolNavTree
 */

"use client";

import React, { Suspense, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { TreeItem } from "./TreeItem";
import {
  SIDEBAR_TOOL_SECTIONS,
  type SidebarToolLink,
  type SidebarToolSection,
} from "./sidebar-tool-sections";
import { sidebarSectionForPath } from "./sidebar-active-section";
import {
  ALL_SIDEBAR_SECTION_IDS,
  toggleExpandedSection,
  withSectionExpanded,
} from "./sidebar-section-expansion";

/**
 * Team and school profile pages (`/@<team>` handles, and the
 * `/teams/<team>` and `/schools/<school>` addresses they moved
 * from) are opened from the Team Rankings table rather than nested
 * under its own `/rank` route, so a plain
 * `pathname === tool.href` match never lights that row up while you
 * are reading one — the tree looked like it had lost track of where
 * you were the moment you followed a rankings link. Both prefixes
 * count as "still on Team Rankings", same as `EXTRA_SIDEBAR_HREFS`
 * already treats them for keeping the sidebar itself mounted
 * (`sidebar-routes.ts`).
 */
const TEAM_RANKINGS_HREF = "/rank";
const TEAM_RANKINGS_PROFILE_PREFIXES = ["/@", "/teams", "/schools"];

/** Strip a leading `?` so callers can pass `useSearchParams().toString()` or `location.search`. */
function normalizeSearch(search: string | null | undefined): string {
  if (!search) return "";
  return search.startsWith("?") ? search.slice(1) : search;
}

function splitToolHref(href: string): { path: string; params: URLSearchParams } {
  const i = href.indexOf("?");
  if (i === -1) return { path: href, params: new URLSearchParams() };
  return { path: href.slice(0, i), params: new URLSearchParams(href.slice(i + 1)) };
}

/**
 * Whether `tool` is the current destination. `search` is the page query so
 * rows with a query string light up, and a bare path sibling (e.g. Shared
 * Cites vs `?searchOutlines=1`) does not steal the highlight when that flag
 * is set.
 */
export function isToolActive(
  tool: Pick<SidebarToolLink, "href" | "aliases" | "exact">,
  pathname: string | null,
  search: string | null = null,
): boolean {
  if (pathname == null) return false;
  const { href } = tool;
  const { path: hrefPath, params: hrefParams } = splitToolHref(href);
  const currentParams = new URLSearchParams(normalizeSearch(search));

  if (pathname === hrefPath) {
    if ([...hrefParams.keys()].length > 0) {
      return [...hrefParams.entries()].every(([key, value]) => currentParams.get(key) === value);
    }
    // Bare Shared Cites is inactive while a query sibling owns the Outlines flag.
    if (hrefPath === "/research/cards" && currentParams.get("searchOutlines") === "1") {
      return false;
    }
    return true;
  }
  // A row's aliases (see `SidebarToolLink.aliases`) count with every page
  // below them, e.g. `/topics` under Practice.
  if (
    tool.aliases?.some(
      (alias) => pathname === alias || pathname.startsWith(`${alias}/`),
    )
  ) {
    return true;
  }
  if (href !== TEAM_RANKINGS_HREF) return false;
  // One address per format tab: `/rank/VCX`, `/rank/college-policy`, `/rank/PARLI`, ….
  if (pathname.startsWith(`${href}/`)) return true;
  return TEAM_RANKINGS_PROFILE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export interface ToolNavTreeProps {
  /**
   * Whether the sections start expanded. `true` (the sidebar's own default)
   * opens every one of them; the mobile mount below `md` passes `false`,
   * where the tree sits inline under the quick-link tiles and even one
   * expanded section would push the video grid off the screen.
   */
  defaultExpanded?: boolean;
  /**
   * Id of the open section, when a parent owns the accordion. `VideoSidebarTree`
   * passes this so its own Debates node takes part: opening a tool
   * section there closes Debates, and vice versa.
   */
  expandedSectionIds?: readonly string[];
  /** Present together with {@link ToolNavTreeProps.expandedSectionIds}. */
  onToggleSection?: (sectionId: string) => void;
  /**
   * Render only these tool sections, in this order, instead of all of
   * {@link SIDEBAR_TOOL_SECTIONS} — the `/research/cards` sidebar passes
   * `[RESEARCH_SECTION_ID]` to be exactly the research tools next to its
   * document panels. Omit for the whole tree.
   */
  sectionIds?: readonly string[];
}

/**
 * Research tool sections in the sidebar. Uses `useSearchParams()` for
 * query-aware active rows, so the inner tree sits under Suspense — same
 * CSR-bailout pattern as {@link SidebarIconRail}.
 */
export function ToolNavTree(props: ToolNavTreeProps = {}) {
  return (
    <Suspense fallback={null}>
      <ToolNavTreeInner {...props} />
    </Suspense>
  );
}

function ToolNavTreeInner({
  defaultExpanded = true,
  expandedSectionIds,
  onToggleSection,
  sectionIds,
}: ToolNavTreeProps = {}) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const isControlled = onToggleSection != null;

  const sections = React.useMemo(
    () =>
      sectionIds
        ? sectionIds
            .map((id) => SIDEBAR_TOOL_SECTIONS.find((section) => section.id === id))
            .filter((section): section is SidebarToolSection => section != null)
        : SIDEBAR_TOOL_SECTIONS,
    [sectionIds],
  );
  const showsWholeTree = sectionIds == null;

  // On a filtered tree the route often sits in a section that isn't rendered
  // — `/research/cards` is a dock destination, in no tool section at all — which would
  // leave the column with a heading and no links. Fall back to the first
  // section shown, so the research list is open on arrival.
  const matchedSectionId = sidebarSectionForPath(pathname);
  const routeSectionId =
    showsWholeTree || sections.some((section) => section.id === matchedSectionId)
      ? matchedSectionId
      : sections[0]?.id ?? null;

  const [ownExpanded, setOwnExpanded] = useState<readonly string[]>(() =>
    defaultExpanded ? ALL_SIDEBAR_SECTION_IDS : [],
  );

  // The route's own section is opened on navigation even if it was collapsed
  // by hand, so following a link never lands you on a page whose section is
  // shut. Nothing else is closed — sections are independent now.
  useEffect(() => {
    if (isControlled || !defaultExpanded || routeSectionId == null) return;
    setOwnExpanded((current) => withSectionExpanded(current, routeSectionId));
  }, [routeSectionId, isControlled, defaultExpanded]);

  const expanded = isControlled ? expandedSectionIds ?? [] : ownExpanded;
  const isExpanded = (id: string) => expanded.includes(id);

  const toggleSection = (id: string) => {
    if (isControlled) {
      onToggleSection?.(id);
      return;
    }
    setOwnExpanded((current) => toggleExpandedSection(current, id));
  };

  return (
    <>
      {sections.map((section) => (
        <TreeItem
          key={section.id}
          level={1}
          title={section.title}
          icon={section.icon}
          // `section.href` is the section's flagship tool — where a
          // ctrl/shift/middle-click on the heading goes.
          sectionHref={section.href}
          expanded={isExpanded(section.id)}
          onToggleExpand={() => toggleSection(section.id)}
        >
          {section.tools.map((tool) => (
            <TreeItem
              key={tool.href}
              level={3}
              href={tool.href}
              title={tool.title}
              icon={tool.icon}
              isActive={isToolActive(tool, pathname, search)}
            />
          ))}
        </TreeItem>
      ))}
    </>
  );
}
