"use client"

import { usePathname } from "next/navigation"
import { ChevronsLeft } from "lucide-react"
import { LibrarySidebarTree } from "@debate-ai/videos"

import { ChromeErrorBoundary } from "../../../lib/ui/layout/chrome-error-boundary"
import {
  isCardsWorkspacePath,
  showsReasonDocsPanels,
} from "@debate-ai/reason-docs/lib/reason-docs/sidebar-routes"
import { isDocsPath } from "../../../lib/layout/frame-navigation"
import { CategoryDock } from "../CategoryDock"
import { ReasonDocsSidebarPanels } from "@debate-ai/reason-docs/docs/ReasonDocsSidebarPanels"
import { PracticeSidebarNav } from "./PracticeSidebarNav"
import { TeamworkSidebarNav } from "./TeamworkSidebarNav"

/**
 * Where the help docs (`debate-help-docs`' docs layout) portal their page
 * tree into this column on `/docs`, so the docs' navigation is a section of
 * the app sidebar rather than a second sidebar beside it.
 */
export const DOCS_SIDEBAR_SLOT_ID = "app-sidebar-docs-slot"

/**
 * The contents of the app's sidebar column (`AppSidebarShell`): the same
 * dock and tree the `/videos` column holds, with whatever the page needs
 * merged in as sections of it. Each region renders in its own error boundary
 * — this renders from the root layout, so a throw in any one region must
 * cost only that region, not the page (see `chrome-error-boundary.tsx`):
 *
 * - **The embedded dock** at the top, sticky as the column scrolls — except
 *   on the Teamwork section list (`teamworkNav`). That column is the page's
 *   section nav beside the icon rail, and the rail already carries the app
 *   destinations the dock would repeat, so the section list starts at the
 *   top of the column. Expanding the rail brings the dock back with the
 *   library tree. The phone bottom bar is a separate `CategoryDock` instance
 *   and is unaffected.
 * - **The REASON docs panels** on `/reason-editor` and the `/research/cards`
 *   Research Workspace (`showsReasonDocsPanels`). On `/reason-editor` they
 *   fill the column below the dock and replace the library tree. On Shared
 *   Cites (`/research/cards`) they stack above the library tree so the
 *   original sidebar stays mounted while the document panels show — when
 *   that column is on screen. Cite search itself keeps the column hidden
 *   beside the icon rail (`isCiteSearchPath`); nested cards tools still
 *   open it. The dock above stays as the way back to every other destination.
 * - **The Teamwork section list** on `/research` while the icon rail is up
 *   (`teamworkNav`): Videos-style section nav for Team & Research, Round Prep,
 *   Coaching, Practice, and Progress & Rewards, replacing the library tree. Expanding
 *   the rail swaps this back for the full tree.
 * - **The library tree** — Videos (Lectures is one of its rows) and the tool
 *   sections — on every route but the editor docs rail and the Teamwork
 *   secondary column. The site links that used to sit under it as a footer
 *   row are a submenu of the account menu now (`nav-user.tsx`).
 * - **The help docs' page tree** on `/docs` ({@link DOCS_SIDEBAR_SLOT_ID}) is
 *   the whole column: the docs' own Learn section and pages, with no app dock
 *   and no tool sections above it. Off /docs the tree ends in a collapsed
 *   "Learning" section listing every docs page instead (`DocsNavTree`).
 *   Settings is a button leading the row (`SidebarSettingsButton`).
 */
export function AppSidebar({
  docsPanels: allowDocsPanels = true,
  teamworkNav = false,
  practiceNav = false,
  onCollapseToRail,
}: {
  /** False swaps the docs panels for the tree, as the editor's expanded rail does. */
  docsPanels?: boolean
  /**
   * True on the Teamwork hub while the icon rail is showing: swap the library
   * tree for the Teamwork section list (`TeamworkSidebarNav`), and leave the
   * embedded dock out so that list is the top of the column.
   */
  teamworkNav?: boolean
  /**
   * True on the Practice hub while the icon rail is showing: swap the library
   * tree for the Practice section list (`PracticeSidebarNav`), and leave the
   * embedded dock out so that list is the top of the column.
   */
  practiceNav?: boolean
  /** Present to show the button that collapses the column back into the icon rail. */
  onCollapseToRail?: () => void
} = {}) {
  const pathname = usePathname()
  const docsPath = isDocsPath(pathname)
  const docsPanels = allowDocsPanels && showsReasonDocsPanels(pathname)
  const cardsWorkspace = isCardsWorkspacePath(pathname)
  const secondarySectionNav = teamworkNav || practiceNav
  // Shared Cites keeps the tool tree under the docs panels; editor routes and
  // the Teamwork / Practice secondary columns still swap the tree out. /docs
  // is the docs tree alone: no app dock, no tool sections.
  const showLibraryTree = !docsPath && (!docsPanels || cardsWorkspace) && !secondarySectionNav

  return (
    <>
      {/* The Teamwork / Practice section list is the whole column beside the
          rail; the dock would sit on top of it as a second app bar. */}
      {!secondarySectionNav && !docsPath && (
        <ChromeErrorBoundary label="CategoryDock">
          <CategoryDock embedded />
        </ChromeErrorBoundary>
      )}
      {onCollapseToRail && (
        <button
          type="button"
          onClick={onCollapseToRail}
          className="flex shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <ChevronsLeft className="size-4 shrink-0" aria-hidden="true" />
          Collapse to icons
        </button>
      )}
      {docsPanels && (
        <ChromeErrorBoundary label="ReasonDocsSidebarPanels">
          <ReasonDocsSidebarPanels
            className={cardsWorkspace ? "shrink-0" : "min-h-0 flex-1"}
            fill={!cardsWorkspace}
          />
        </ChromeErrorBoundary>
      )}
      {teamworkNav && (
        <ChromeErrorBoundary label="TeamworkSidebarNav">
          <TeamworkSidebarNav />
        </ChromeErrorBoundary>
      )}
      {practiceNav && (
        <ChromeErrorBoundary label="PracticeSidebarNav">
          <PracticeSidebarNav />
        </ChromeErrorBoundary>
      )}
      {showLibraryTree && (
        <ChromeErrorBoundary label="LibrarySidebarTree">
          <LibrarySidebarTree />
        </ChromeErrorBoundary>
      )}
      {isDocsPath(pathname) && <div id={DOCS_SIDEBAR_SLOT_ID} className="shrink-0" />}
    </>
  )
}

