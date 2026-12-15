/**
 * @fileoverview Collapsible navigation tree shown in the persistent left
 * sidebar on the videos pages. Structure:
 *   Debates (h1, expandable, heading-only)
 *     -> Watch Debates (h2, plain link), then the former Debates rows
 *        (Practice, Tournaments, Rankings). Rankings carries a season-entry
 *        total badge (College Policy + HS Policy + Forum + Individual +
 *        Parli), abbreviated like Lectures via `formatCount`. Hall of Fame
 *        is not a sidebar row — it lives on the videos page format cards /
 *        quick links; `/videos/goat` still works. My Playlists and Watch
 *        History live beside the library search bar (`LibraryToolbarControls`).
 *   Research (h1, expandable) -> tool links (including Topics)
 *     — this trailing portion is `ToolNavTree`, shared with the non-video
 *       tool pages those links point to (see `ToolNavTree`'s file comment).
 *   Learning (h1) -> News first, then Lectures, Homepage
 *     and the docs tree (`DocsNavTree`)
 *
 * Watch Debates is every format's round videos in one listing, with the
 * lecture library's Formats section (Worlds, NSDA Speech, Parli …) on its
 * page; Lectures is the rest of the lecture library and lives under
 * Learning. The per-format round pages (`/videos/college`, `/policy`, `/ld`,
 * `/pf`) have no row of their own but still render, and light up Watch
 * Debates. Lecture categories live only on the lectures page itself, as a bar
 * of category cards (`LectureCategoryGridGallery`). Lectures lights
 * up on the lecture-library pages outside the Formats section
 * (`browsingLectures`), via `DocsNavTree`.
 *
 * The h1 sections are groupings, not destinations: a plain click on one only
 * toggles it (a ctrl/shift/middle-click still opens its flagship page in a
 * new tab, via `TreeItem`'s `sectionHref`). Debates and the `ToolNavTree`
 * sections form one accordion — exactly one is open and a closed section
 * renders none of its links. The open one follows the route, which is what
 * makes clicking an app dock button load that destination's section and
 * nothing else (see `sidebar-active-section`).
 *
 * Every row draws a plain gray Lucide glyph.
 */

"use client";

import React, { Suspense, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Clapperboard } from "lucide-react";
import { TreeItem } from "./TreeItem";
import { ToolNavTree, isToolActive } from "./ToolNavTree";
import { DocsNavTree } from "./DocsNavTree";
import {
  VIDEO_ROUNDS_LINK,
  VIDEO_STRATEGY_LECTURES_LINK,
} from "./sidebar-video-links";
import { VIDEOS_SECTION_DEBATE_LINKS } from "./sidebar-tool-sections";
import {
  VIDEOS_SECTION_ID,
  VIDEOS_SECTION_TITLE,
  sidebarSectionForPath,
} from "./sidebar-active-section";
import {
  ALL_SIDEBAR_SECTION_IDS,
  toggleExpandedSection,
  withSectionExpanded,
} from "./sidebar-section-expansion";
import { useSeasonRankingsSidebarCount } from "@debate-ai/rankings/src/leaderboard/hooks/useSeasonRankingsSidebarCount";

/** Rankings row in {@link VIDEOS_SECTION_DEBATE_LINKS}; its count badge uses the season entry total. */
const RANKINGS_HREF = "/rank";

interface VideoSidebarTreeProps {
  /** Per-category video counts, keyed by quick-link id. */
  counts?: Record<string, number>;
  /**
   * Whether the page is browsing the lecture library outside its Formats
   * section (`/lectures` or one of its other categories). Lights Lectures
   * under Learning even when `activeId` is unset, as it is on a category
   * page.
   */
  browsingLectures?: boolean;
  /** Id of the currently active nav item, used for highlighting. */
  activeId?: string;
  /**
   * Optional override for the Rankings season-entry badge (tests). When
   * omitted, the live current-season total is loaded once per page.
   */
  rankingsCount?: number;
}

/**
 * Full videos sidebar tree. Uses `useSearchParams()` for query-aware active
 * rows, so the inner tree sits under Suspense — same CSR-bailout pattern as
 * {@link SidebarIconRail}.
 */
export function VideoSidebarTree(props: VideoSidebarTreeProps) {
  return (
    <Suspense fallback={null}>
      <VideoSidebarTreeInner {...props} />
    </Suspense>
  );
}

function VideoSidebarTreeInner({
  counts,
  browsingLectures = false,
  activeId,
  rankingsCount: rankingsCountProp,
}: VideoSidebarTreeProps) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const fetchedRankingsCount = useSeasonRankingsSidebarCount();
  const rankingsCount = rankingsCountProp ?? fetchedRankingsCount;
  // Debates and the tool sections are one accordion: this component owns
  // which of them is open and hands the same state down to `ToolNavTree`, so
  // opening a tool section closes Debates rather than stacking on top of it.
  const routeSectionId = sidebarSectionForPath(pathname);
  const [expandedSectionIds, setExpandedSectionIds] =
    useState<readonly string[]>(ALL_SIDEBAR_SECTION_IDS);

  const expandSection = React.useCallback((sectionId: string) => {
    setExpandedSectionIds((current) => withSectionExpanded(current, sectionId));
  }, []);

  const toggleSection = React.useCallback((sectionId: string) => {
    setExpandedSectionIds((current) => toggleExpandedSection(current, sectionId));
  }, []);

  // Re-open the section holding the route on navigation — nothing else closes.
  useEffect(() => {
    if (routeSectionId == null) return;
    expandSection(routeSectionId);
  }, [routeSectionId, expandSection]);

  const videosExpanded = expandedSectionIds.includes(VIDEOS_SECTION_ID);
  const strategyLecturesActive =
    activeId === VIDEO_STRATEGY_LECTURES_LINK.id || browsingLectures;

  return (
    <nav className="flex flex-col gap-3 text-sm" aria-label={VIDEOS_SECTION_TITLE}>
      <TreeItem
        level={1}
        title={VIDEOS_SECTION_TITLE}
        icon={Clapperboard}
        sectionHref={VIDEO_ROUNDS_LINK.href}
        expanded={videosExpanded}
        onToggleExpand={() => toggleSection(VIDEOS_SECTION_ID)}
      >
        <TreeItem
          level={2}
          plain
          href={VIDEO_ROUNDS_LINK.href}
          title={VIDEO_ROUNDS_LINK.title}
          icon={VIDEO_ROUNDS_LINK.glyph}
          count={counts?.[VIDEO_ROUNDS_LINK.id]}
          exactCount={VIDEO_ROUNDS_LINK.exactCount}
          isActive={activeId === VIDEO_ROUNDS_LINK.id}
        />

        {VIDEOS_SECTION_DEBATE_LINKS.map((tool) => (
          <TreeItem
            key={tool.href}
            level={2}
            plain
            href={tool.href}
            title={tool.title}
            icon={tool.icon}
            count={tool.href === RANKINGS_HREF ? rankingsCount : undefined}
            isActive={isToolActive(tool, pathname, search)}
          />
        ))}
      </TreeItem>

      <ToolNavTree expandedSectionIds={expandedSectionIds} onToggleSection={toggleSection} />

      {/* News first, then Lectures, Homepage and the
          docs tree; on /docs the docs layout portals its own tree in below
          the column. */}
      <DocsNavTree
        strategyLecturesActive={strategyLecturesActive}
        lectureCount={counts?.[VIDEO_STRATEGY_LECTURES_LINK.id]}
      />
    </nav>
  );
}
