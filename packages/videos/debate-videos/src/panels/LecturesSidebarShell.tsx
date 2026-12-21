"use client"

/**
 * @fileoverview The videos sidebar — the app dock, the nav tree and the site
 * footer — wrapped around a `/videos` page that is not the video grid.
 *
 * `LecturesVideoGridView` renders that column itself, with the search
 * controls in it. The in-library dictionary branch and the rankings
 * (`/practice/rankings`) are separate branches of {@link LecturesPage} that
 * returned their content on its own, so following either link *out of* the
 * sidebar left a page with no sidebar to follow the next one from — and no
 * dock either, because `hasEmbeddedDock` reports every `/videos` path as
 * already carrying a sidebar-hosted dock, which is what tells the app's
 * `CategoryDock` to keep its fixed top-left instance hidden. The result was
 * two destinations in the tree that, on a desktop, answered with no
 * navigation at all beyond a "Back" link.
 *
 * The search controls are not here, and are not in the grid's `<aside>`
 * either: they sit at the top of the results panel. So this
 * column and that one now hold the same things, at the same widths, and the
 * sidebar does not change shape when you cross into one of these pages.
 *
 * By default the chrome is the half-collapsed labelled icon rail (same as
 * `AppSidebarShell`); expanding it reveals this full library tree.
 *
 * The `md:hidden` block below it is the other half of the same problem. The
 * `<aside>` is `md+` only, and `hasEmbeddedDock` reports every `/videos` path
 * as already carrying a sidebar-hosted dock — which keeps `CategoryDock`'s
 * mobile bottom bar hidden too. On a phone that left these two pages with no
 * navigation whatsoever. It carries what the grid's own mobile block carries:
 * the quick-link tiles, the tool tree (collapsed), and the footer.
 *
 * @module panels/LecturesSidebarShell
 */

import type React from "react"
import { ChevronsLeft } from "lucide-react"

import { QuickLinksGrid } from "../components/navigation/category-gallery/QuickLinksGrid"
import { DocsNavTree } from "../components/navigation/sidebar-nav/DocsNavTree"
import { SidebarIconRail } from "../components/navigation/sidebar-nav/SidebarIconRail"
import { ToolNavTree } from "../components/navigation/sidebar-nav/ToolNavTree"
import { VideoSidebarTree } from "../components/navigation/sidebar-nav/VideoSidebarTree"
import { Footer } from "../ui/layout/footer"
import { ResizableSidebarLayout } from "../ui/layout/ResizableSidebarLayout"
import {
  setSidebarRailExpanded,
  useSidebarRailExpanded,
} from "../ui/layout/sidebar-rail"

export interface LecturesSidebarShellProps {
  /** App-owned navigation dock, rendered at the top of the column. */
  dockSlot?: React.ReactNode
  /**
   * App-owned account menu, pinned at the column's foot beside the hide
   * button. It carries the site links as a submenu, so when it is given the
   * column drops its own footer link row.
   */
  accountSlot?: React.ReactNode
  /**
   * Compact account menu for the icon rail's foot: avatar only, no name.
   * Falls back to `accountSlot` when the host does not pass one.
   */
  railAccountSlot?: React.ReactNode
  /** Per-category video counts, keyed by quick-link id. */
  counts?: Record<string, number>
  /** Quick-link id of the page inside this shell, for highlighting. */
  activeId?: string
  children: React.ReactNode
}

export function LecturesSidebarShell({
  dockSlot,
  accountSlot,
  railAccountSlot,
  counts,
  activeId,
  children,
}: LecturesSidebarShellProps) {
  const railExpanded = useSidebarRailExpanded()
  const showRail = !railExpanded

  return (
    // Same resizable column as the grid view's (`ResizableSidebarLayout`): the
    // dock arrives already sized to it, so it cannot reach across the border
    // onto the page beside it, and the width the user dragged to carries over.
    <ResizableSidebarLayout
      appChrome
      className="bg-background"
      autoCollapse={showRail}
      rail={showRail ? <SidebarIconRail footer={railAccountSlot ?? accountSlot} /> : null}
      footer={accountSlot}
      sidebar={
        <>
          {dockSlot}
          {railExpanded ? (
            <button
              type="button"
              onClick={() => setSidebarRailExpanded(false)}
              className="flex shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <ChevronsLeft className="size-4 shrink-0" aria-hidden="true" />
              Collapse to icons
            </button>
          ) : null}

          <VideoSidebarTree
            counts={counts}
            activeId={activeId}
          />

          {accountSlot ? null : <Footer />}
        </>
      }
    >
      {/* Below md the sidebar is gone and the app dock's fixed instance stays
          hidden, so without this the page answers with no way out of it but
          the browser's Back button. */}
      <div className="md:hidden p-3">
        <QuickLinksGrid counts={counts} activeId={activeId} />

        <nav className="mb-6 flex flex-col gap-3 text-sm" aria-label="Tools">
          <ToolNavTree defaultExpanded={false} />
          <DocsNavTree
            defaultExpanded={false}
            strategyLecturesActive={activeId === "lectures"}
            lectureCount={counts?.lectures}
          />
        </nav>

        <Footer />
      </div>

      {children}
    </ResizableSidebarLayout>
  )
}
