"use client"

import type React from "react"
import { useEffect } from "react"
import { usePathname } from "next/navigation"
import {
  ResizableSidebarLayout,
  SidebarIconRail,
  setSidebarCollapsed,
  setSidebarRailExpanded,
  useSidebarCollapsed,
  useSidebarRailExpanded,
} from "@debate-ai/videos"
import { isCardsWorkspacePath, isCiteSearchPath, showsReasonDocsPanels } from "@debate-ai/reason-docs/lib/reason-docs/sidebar-routes"
import { isEditorPathname } from "@debate-ai/reason-docs/lib/reason-docs/route-selection"
import { managesOwnDockClearance } from "../../lib/layout/dock-clearance"
import { isGenericToolSidebarRoute, ownsItsLayout } from "../../lib/sidebar-routes"
import { isPracticeHubPath } from "../../lib/practice-hub-path"
import { isTeamworkHubPath } from "../../lib/teamwork-hub-path"
import { AppSidebar } from "./app-sidebar/app-sidebar"
import { SidebarAccount } from "./app-sidebar/sidebar-account"

/**
 * Puts the app's one sidebar beside every page that is not in the video
 * library — the same column the `/videos` pages draw for themselves
 * (`ResizableSidebarLayout` with the dock and `VideoSidebarTree`), so the
 * sidebar is the same thing everywhere: the same width the reader last
 * dragged it to, the same hide button and Ctrl/Cmd+B, and the same tree of
 * Videos (Lectures is one of its rows) and the tool sections.
 *
 * Without this, following one of the tree's links off `/videos` (into
 * `/coaching`, `/practice`, …) landed on a page with no sidebar at all.
 * Mounted once in the root layout, it wraps every page whose path matches a
 * tree entry (`isGenericToolSidebarRoute`); `/docs` passes `always`.
 *
 * What the column holds beyond the shared tree is merged in as sections of
 * it (`AppSidebar`): the REASON docs panels on `/reason-editor` and the
 * cards workspace, the help docs' page tree on `/docs`, and the account
 * menu pinned at its foot beside the hide button. On `/reason-editor` the
 * docs panels replace the tree; on cards routes they stack above it so the
 * library tree stays mounted when that column is on screen.
 *
 * Nested cards tools (`/research/cards/library` and the rest of that
 * subtree except cite search) open the column if it was hidden: Topic
 * Starters and My Personal Documents sit above the tool tree, so it starts
 * with both on screen. Cite search (`isCiteSearchPath`: `/research/cards`
 * and `/cite/{slug}`) already has a results sidebar of its own, so the
 * wide column stays hidden beside the icon rail — the same default as
 * ordinary tool pages. Expanding the rail still reveals the tree.
 *
 * `/docs` and `/journal` do the same (`always`, from `DocsAppChrome`):
 * Fumadocs' own desktop sidebar is CSS-hidden and the Learning page tree is
 * portaled into this column, so a previously collapsed sidebar would leave
 * MDX docs with no navigation on screen.
 *
 * By default the chrome is the half-collapsed icon rail (`SidebarIconRail`):
 * Debate, Research, and Learn apps as labelled squares (Forums, Lectures, AI
 * Journal, Docs in the Learn stack). On editor, `/docs`, nested cards tools,
 * and the Teamwork hub (`/research`) the wide column beside the rail still
 * carries document / fdocs panels or the Teamwork section list. Cite search
 * keeps only the rail beside its own results column. The rail does not
 * draw an expand control. Once the rail is expanded, collapsing back is the
 * "Collapse to icons" control. The fully-hidden choice
 * (Ctrl/Cmd+B) is still app-wide and persisted (`sidebar-collapse`).
 *
 * `/debate` and `/research/docs` fill the viewport with a workspace sidebar
 * of their own (`ownsItsLayout`, in @debate-ai/videos' `sidebar-routes`), so
 * there the column starts collapsed (`autoCollapse`) while the rail stays:
 * the page's own sidebar is the secondary column, and the app's still peeks
 * out from the left edge when expanded. The account row does not go with a
 * hidden column: a slim strip at the left edge keeps the account menu,
 * Settings and a button that shows the column (`collapsedFooter`) when there
 * is no rail. The icon rail carries the same compact row while its wide
 * column is hidden, and `/settings` is a generic sidebar route, so Settings
 * has the full row like every other page. Below `md` the column is not drawn
 * at all: the bottom dock's Sidebar button opens `MobileSidebarDrawer`
 * instead, with the same tree.
 */
export function AppSidebarShell({
  children,
  always = false,
}: {
  children: React.ReactNode
  /** Wrap whatever the route — for /docs, which is no tool-tree destination (`DocsAppChrome`). */
  always?: boolean
}) {
  const pathname = usePathname()

  const ownLayout = ownsItsLayout(pathname)
  const cardsWorkspace = isCardsWorkspacePath(pathname)
  const citeSearch = isCiteSearchPath(pathname)
  const teamworkHub = isTeamworkHubPath(pathname)
  const practiceHub = isPracticeHubPath(pathname)
  const editorOpen = isEditorPathname(pathname)
  // Nested cards tools still need the docs/tree column; cite search already
  // draws its own results sidebar, so the rail is enough beside that.
  const cardsNavColumn = cardsWorkspace && !citeSearch
  // `/settings` fills the viewport and scrolls inside its pane — don't force
  // a second min-h-screen on the content column that can outgrow the shell.
  const settingsViewport = managesOwnDockClearance(pathname)
  const railExpanded = useSidebarRailExpanded()
  const columnHidden = useSidebarCollapsed()
  // Editor / docs / nested cards tools / Teamwork / Practice keep a secondary
  // wide column beside the rail (document panels, fdocs, or the hub's section
  // list). Cite search and ordinary routes leave the rail alone until expanded.
  const secondaryColumn = editorOpen || always || cardsNavColumn || teamworkHub || practiceHub
  const showRail = !railExpanded
  const hideGenericColumn = showRail && (ownLayout || !secondaryColumn)

  useEffect(() => {
    // Docs chrome (`always`), nested cards tools, Teamwork, and Practice need
    // the column open: their navigation lives only in this sidebar on desktop.
    // Cite search does not — its results list is the page's own sidebar.
    if (cardsNavColumn || always || teamworkHub || practiceHub) setSidebarCollapsed(false)
  }, [cardsNavColumn, always, teamworkHub, practiceHub])

  if (!always && !ownLayout && !isGenericToolSidebarRoute(pathname) && !showsReasonDocsPanels(pathname)) {
    return <>{children}</>
  }

  // `null` keeps the rail wrapper while the reader has the tree out, so
  // swapping modes does not remount the page beside the sidebar.
  const rail = showRail ? (
    <SidebarIconRail
      // The wide column carries the account row; with it hidden, the rail does.
      footer={columnHidden || hideGenericColumn ? <SidebarAccount compact /> : undefined}
    />
  ) : null

  return (
    <ResizableSidebarLayout
      appChrome
      autoCollapse={hideGenericColumn}
      className={settingsViewport ? "bg-background max-[640px]:min-h-screen min-[641px]:h-screen min-[641px]:min-h-0 min-[641px]:overflow-hidden" : "bg-background"}
      // `relative` (from the layout) makes the column the containing block for
      // the page's absolutely positioned bits; a column flex box at least a
      // viewport high is what the pages were laid out against before. Settings
      // caps the column to the shell above 640px so blank page scroll cannot
      // open under the pane.
      contentClassName={
        settingsViewport
          ? "flex min-h-0 flex-col max-[640px]:min-h-screen min-[641px]:h-full min-[641px]:overflow-hidden"
          : "flex min-h-screen flex-col"
      }
      rail={rail}
      sidebar={
        <AppSidebar
          docsPanels={!(editorOpen && railExpanded)}
          // Teamwork's and Practice's section lists are the secondary column
          // while the rail is up; expanding the rail swaps them for the full
          // library tree.
          teamworkNav={teamworkHub && showRail}
          practiceNav={practiceHub && showRail}
          onCollapseToRail={railExpanded ? () => setSidebarRailExpanded(false) : undefined}
        />
      }
      footer={<SidebarAccount />}
      // A page with its own sidebar starts with the column hidden when there
      // is no rail; the account menu stays at the left edge instead.
      collapsedFooter={!showRail && ownLayout ? <SidebarAccount compact /> : undefined}
    >
      {children}
    </ResizableSidebarLayout>
  )
}
