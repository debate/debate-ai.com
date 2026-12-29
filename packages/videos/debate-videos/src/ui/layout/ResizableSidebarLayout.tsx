"use client"

/**
 * @fileoverview The app's persistent left sidebar column, made drag-resizable
 * with `react-resizable-panels`.
 *
 * Every page that carries the tool sidebar — the app shell's generic column
 * (`AppSidebarShell` in debate-webview), the video grid and the videos
 * sidebar shell — renders it through this one component, so they share the
 * same width, the same handle and the same saved size. Crossing from `/videos`
 * to `/coaching` does not change the column's shape.
 *
 * - **Width is in pixels, and persisted.** The panel keeps its pixel width
 *   when the window resizes (`preserve-pixel-size`), and the last width the
 *   user dragged to is stored under {@link SIDEBAR_WIDTH_KEY} and restored on
 *   mount. The restore happens in a layout effect rather than through
 *   `defaultSize` so the server render and the first client render agree.
 * - **Double-clicking the handle** resets the column to its default width
 *   (the library's built-in behaviour for a panel with a `defaultSize`).
 * - **The page, not the panel, scrolls.** The library's group and panels clip
 *   and scroll their own content by default; that is overridden so the column
 *   stays a sticky, viewport-high `<aside>` inside whatever scrolls the page,
 *   exactly as the fixed-width column did.
 * - **Below `md` there is no sidebar.** The panel and the handle are hidden
 *   with CSS rather than unmounted, so crossing the breakpoint never remounts
 *   the page beside them (a framed destination would reload). The aside uses
 *   `flex max-md:hidden` (not `hidden md:flex`): `/docs` loads a second
 *   Tailwind sheet (`debate-help-docs`' `docs.css`) that re-emits `.hidden`
 *   after the app's CSS and may omit `md:flex`, which would leave the column
 *   at `display: none` on desktop while the panel still reserved its width.
 *   The library cannot see that the panel is hidden and keeps giving it a
 *   share of the row, so CSS also makes the content panel fill the row there.
 *   Without that the content shrank by the hidden share, the library re-measured
 *   the narrower row, dropped the sidebar and grew it back, on every frame.
 *   CSS rather than state, so the server's markup is already right.
 * - **Crossing `md` is not a choice.** Hiding the panel reports a width of 0,
 *   the same as dragging it shut, so reports are ignored while it is hidden and
 *   the hidden/shown choice and saved width come back as they were.
 *
 * - **It can be hidden.** The button at the foot of the column, Ctrl/Cmd+B
 *   (outside text fields, where it means bold), or dragging the handle past
 *   half the minimum width collapses the column to nothing; a tab on the left
 *   edge, the same shortcut or dragging the handle back out brings it back.
 *   The choice is one for the whole app (`sidebar-collapse.ts`), so it holds
 *   across pages, and the app dock floats while the column is hidden.
 * - **Pages with a sidebar of their own collapse it.** With `autoCollapse`
 *   (the REASON docs workspace, the flow workspace) the column starts hidden
 *   so the page's own sidebar is the only one on screen, and it can still be
 *   shown or pinned. That is a choice for this page alone: it never touches
 *   the app-wide hidden/shown choice, and leaving the page restores it.
 *
 * - **A rail can sit to its left.** With the `rail` prop (the icon rail,
 *   `SidebarIconRail`) the column is the second of two: the rail keeps its own
 *   fixed width at the window's left edge, and the tab that shows a hidden
 *   column is measured from the rail's right edge instead. `rail={null}` keeps
 *   that wrapper while showing no rail, so a page that switches between the
 *   two does not remount what is beside the sidebar.
 * - **A hidden column keeps its foot.** With `collapsedFooter` (and no `rail`)
 *   a slim strip stays at the window's left edge while the column is hidden,
 *   holding that footer — the app's compact account menu — so the user menu
 *   does not go away with the column. Like the rail it keeps its own width and
 *   the show-sidebar control sits in the strip.
 * - **The persistent video player docks here.** An empty mount under the
 *   scrolling area (`#persistent-video-player-dock`) holds the persistent
 *   video player while it is sidebar-docked, so its width follows the column.
 *   The mount collapses when empty (`empty:hidden`).
 *
 * While a drag is in progress the library sets `pointer-events: none` on the
 * panels, so a same-origin frame in the content column cannot swallow the
 * pointer mid-drag.
 *
 * @module ui/layout/ResizableSidebarLayout
 */

import type React from "react"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { PanelLeftClose, PanelLeftOpen } from "lucide-react"
import { Group, Panel, Separator, usePanelRef, type PanelSize } from "react-resizable-panels"
import { playUISoundEffect } from "@debate-ai/timer"

import { cn } from "../lib/utils"
import { setSidebarCollapsed, toggleSidebarCollapsed, useSidebarCollapsed } from "./sidebar-collapse"
import { useSidebarIconHover } from "./sidebar-icon-hover"
import { SIDEBAR_RAIL_WIDTH } from "./sidebar-rail"
import { PERSISTENT_VIDEO_PLAYER_DOCK_ID } from "../../components/videos/player/player-sidebar-dock"

/** localStorage key for the sidebar width the user last dragged to, in px. */
export const SIDEBAR_WIDTH_KEY = "app-sidebar-width"
/** Default sidebar width, in px — also what a double-click on the handle restores. */
export const SIDEBAR_DEFAULT_WIDTH = 137
/** Narrowest the column can be dragged: the dock still fits on one row. */
export const SIDEBAR_MIN_WIDTH = 137
/** Widest the column can be dragged. */
export const SIDEBAR_MAX_WIDTH = 448

/**
 * The width to restore a collapsed column to: the user's stored width,
 * clamped, or the default.
 */
export function clampedSidebarWidth(stored: number | null): number {
  if (stored === null) return SIDEBAR_DEFAULT_WIDTH
  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, stored))
}

function readStoredWidth(): number | null {
  try {
    const value = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY))
    return Number.isFinite(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

/** Tailwind's `max-md`, the range in which CSS hides the panel. */
const BELOW_MD_QUERY = "(width < 48rem)"

function isBelowMd(): boolean {
  return window.matchMedia?.(BELOW_MD_QUERY).matches ?? false
}

function writeStoredWidth(px: number) {
  try {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, String(Math.round(px)))
  } catch {
    // Private mode or blocked storage: the width just isn't remembered.
  }
}

export interface ResizableSidebarLayoutProps {
  /** Contents of the sidebar `<aside>`, in its scrolling area. */
  sidebar: React.ReactNode
  /** Pinned under the scrolling area, beside the hide button (e.g. the account menu). */
  footer?: React.ReactNode
  /** The page beside the sidebar. */
  children: React.ReactNode
  /** Classes for the outer row (e.g. its background). */
  className?: string
  /** Extra classes for the `<aside>`'s scrolling area. */
  sidebarClassName?: string
  /** Classes for the content column. */
  contentClassName?: string
  /** Marks the `<aside>` as app chrome (`data-app-chrome`). */
  appChrome?: boolean
  /**
   * Starts the column hidden on this page, whatever the app-wide choice, for
   * pages that draw a sidebar of their own. Showing or pinning it then lasts
   * until the page changes and is not remembered.
   */
  autoCollapse?: boolean
  /**
   * A narrow column drawn to the left of the sidebar, outside its resizable
   * panels (the icon rail). `null` draws none but keeps the same wrapper;
   * omit it to have no wrapper at all.
   */
  rail?: React.ReactNode
  /**
   * What a slim strip at the left edge holds while the column is hidden, above
   * its own "Show sidebar" button, so the column's footer (the account menu)
   * is not lost with it. Ignored when
   * there is a `rail`, which carries its own footer.
   */
  collapsedFooter?: React.ReactNode
}

export function ResizableSidebarLayout({
  sidebar,
  footer,
  children,
  className,
  sidebarClassName,
  contentClassName,
  appChrome,
  autoCollapse = false,
  rail,
  collapsedFooter,
}: ResizableSidebarLayoutProps) {
  const hasStrip = rail === undefined && collapsedFooter != null
  const panelRef = usePanelRef()
  // Nothing is saved until the stored width has been applied: the panel
  // reports its default size on mount, which would otherwise overwrite it.
  const restored = useRef(false)

  // An `autoCollapse` page mounts the panel collapsed (`defaultSize` 0); the
  // stored width is applied when it is first shown instead.
  const mountedCollapsed = useRef(autoCollapse)

  // Set while the panel is hidden below `md`, until its first report back above.
  const hiddenBelowMd = useRef(false)
  // The sidebar's width does not fit a phone's row, so the library would clamp
  // it. A mount or a change of choice there waits until the panel is drawn.
  const restorePending = useRef(false)

  useLayoutEffect(() => {
    if (isBelowMd()) {
      hiddenBelowMd.current = true
      restorePending.current = true
      restored.current = true
      return
    }
    const stored = readStoredWidth()
    if (stored !== null && !mountedCollapsed.current) {
      try {
        panelRef.current?.resize(stored)
      } catch {
        // The group was not registered yet; the default width stands.
      }
    }
    restored.current = true
  }, [panelRef])

  const storedCollapsed = useSidebarCollapsed()
  // On an `autoCollapse` page the column follows a choice local to the page:
  // hidden until the reader shows or pins it, and hidden again on the next
  // page that asks for it.
  const [shownHere, setShownHere] = useState(false)
  useEffect(() => setShownHere(false), [autoCollapse])
  const collapsed = autoCollapse ? !shownHere : storedCollapsed
  const stripShown = hasStrip && collapsed
  const setCollapsed = useCallback(
    (next: boolean) => (autoCollapse ? setShownHere(!next) : setSidebarCollapsed(next)),
    [autoCollapse],
  )
  // The resize handler is created once; it reads the current setter here.
  const setCollapsedRef = useRef(setCollapsed)
  setCollapsedRef.current = setCollapsed
  const collapsedRef = useRef(collapsed)
  collapsedRef.current = collapsed
  const asideRef = useRef<HTMLElement>(null)
  // Every icon in the column wiggles, bounces, pulses, spins or shakes on hover.
  useSidebarIconHover(asideRef)

  // The choice drives the panel, before paint so a page that collapses it
  // never flashes the column open. `collapse()`/`expand()` are no-ops when the
  // panel is already in that state, so this is safe to repeat.
  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    if (isBelowMd()) {
      restorePending.current = true
      return
    }
    try {
      if (collapsed) panel.collapse()
      else if (panel.isCollapsed()) {
        panel.expand()
        // A panel that mounted collapsed has no width to expand back to.
        if (mountedCollapsed.current) {
          mountedCollapsed.current = false
          panel.resize(clampedSidebarWidth(readStoredWidth()))
        }
      }
    } catch {
      // Not registered with its group yet; the next change applies it.
    }
  }, [collapsed, panelRef])

  // A sound confirms the sidebar opening or closing — the hide/show
  // button, Ctrl/Cmd+B and a drag past the collapse threshold all
  // land here. The first run (mount) is skipped.
  const prevCollapsed = useRef<boolean | null>(null)
  useEffect(() => {
    if (prevCollapsed.current === null) {
      prevCollapsed.current = collapsed
      return
    }
    if (prevCollapsed.current !== collapsed) {
      playUISoundEffect(collapsed ? "popDown" : "popUpOn")
      prevCollapsed.current = collapsed
    }
  }, [collapsed])

  // Ctrl/Cmd+B, except where it already means bold (inputs, editors).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "b" || !(event.metaKey || event.ctrlKey)) return
      if (event.altKey || event.shiftKey || isEditableTarget(event.target)) return
      event.preventDefault()
      if (autoCollapse) setShownHere((shown) => !shown)
      else toggleSidebarCollapsed()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [autoCollapse])

  /** Puts the panel back to the reader's choice when it is drawn again above `md`. */
  const syncAfterBelowMd = useCallback(() => {
    const panel = panelRef.current
    if (!panel) return
    try {
      const hide = collapsedRef.current
      // With nothing pending, the library still has the width from before.
      if (restorePending.current && !(hide && mountedCollapsed.current)) {
        mountedCollapsed.current = false
        if (panel.isCollapsed()) panel.expand()
        // Also before hiding, so showing the column later opens it this wide.
        panel.resize(clampedSidebarWidth(readStoredWidth()))
      }
      restorePending.current = false
      if (hide) panel.collapse()
    } catch {
      // Not registered with its group yet; the next change applies it.
    }
  }, [panelRef])

  const handleResize = useCallback((size: PanelSize, _id: unknown, prev: PanelSize | undefined) => {
    if (isBelowMd()) {
      hiddenBelowMd.current = true
      return
    }
    if (hiddenBelowMd.current) {
      hiddenBelowMd.current = false
      syncAfterBelowMd()
      return
    }
    if (!restored.current || !prev) return
    // A drag past the collapse threshold, or back out of it, is the same
    // choice as the button. Transitions only: the mount-time reports go from
    // one open width to another, so they never overwrite the stored choice.
    if (size.inPixels <= 0) {
      if (prev.inPixels > 0) setCollapsedRef.current(true)
      return
    }
    if (prev.inPixels <= 0) setCollapsedRef.current(false)
    writeStoredWidth(size.inPixels)
  }, [syncAfterBelowMd])

  const group = (
    <Group
      orientation="horizontal"
      // The library's defaults are `height: 100%` and `overflow: hidden`,
      // which would make the group its own scroll container and break the
      // sticky sidebar below.
      style={{ height: "auto", minHeight: "100vh", overflow: "visible" }}
      className={cn(
        "min-h-screen",
        // Below md: no sidebar, no handle. The content panel's own `flex-grow`
        // is under 1 while the library counts the hidden sidebar, and flex
        // leaves the rest of the row empty, so it is forced to fill the row.
        "max-md:[&>[data-panel]:first-child]:hidden! max-md:[&>[data-separator]]:hidden!",
        "max-md:[&>[data-panel]~[data-panel]]:grow!",
        (rail !== undefined || hasStrip) && "min-w-0 flex-1",
        className,
      )}
    >
      <Panel
        id="app-sidebar"
        panelRef={panelRef}
        defaultSize={mountedCollapsed.current ? 0 : SIDEBAR_DEFAULT_WIDTH}
        minSize={SIDEBAR_MIN_WIDTH}
        maxSize={SIDEBAR_MAX_WIDTH}
        collapsible
        collapsedSize={0}
        groupResizeBehavior="preserve-pixel-size"
        onResize={handleResize}
        style={{ overflow: "visible", maxHeight: "none" }}
      >
        <aside
          ref={asideRef}
          data-app-chrome={appChrome || undefined}
          data-collapsed={collapsed || undefined}
          className={cn(
            // `flex max-md:hidden`, not `hidden md:flex`: see fileoverview.
            "flex max-md:hidden min-w-0 flex-col h-screen top-0 overflow-hidden data-[collapsed]:invisible",
            "sticky w-full bg-background/40",
          )}
        >
          <div className={cn("flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-2 py-2", sidebarClassName)}>
            {sidebar}
          </div>
          {/* Persistent video player docks here when not popped out — width
              tracks the column. Empty while the player is floating or closed. */}
          <div
            id={PERSISTENT_VIDEO_PLAYER_DOCK_ID}
            data-persistent-video-player-dock
            className="shrink-0 empty:hidden"
          />
          <div className="flex shrink-0 items-center gap-1 border-t border-border/60 px-1.5 py-1">
            <div className="min-w-0 flex-1">{footer}</div>
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Hide sidebar"
              title="Hide sidebar (Ctrl+B)"
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <PanelLeftClose className="size-3.5" />
            </button>
          </div>
        </aside>
      </Panel>
      <Separator
        aria-label="Resize sidebar"
        className={cn(
          "relative w-px shrink-0 bg-border/60 transition-colors outline-none",
          // A wider, invisible hit area either side of the 1px line.
          "after:absolute after:inset-y-0 after:left-1/2 after:w-2 after:-translate-x-1/2",
          "data-[separator=hover]:bg-primary/50 data-[separator=active]:bg-primary data-[separator=focus]:bg-primary",
        )}
      />
      <Panel id="app-content" minSize={320} style={{ overflow: "visible", maxHeight: "none" }}>
        {/* `relative` makes the column the containing block for the page's
            absolutely positioned bits. Without one, an `sr-only` label in the
            last column of a wide, horizontally scrolling table (the admin
            users table) was placed against the viewport instead, at the
            table's far edge: its overflow escaped every scroller, widened
            the mobile layout viewport to twice the screen, and the fixed
            bottom dock centred itself in that, off to the right. */}
        <div className={cn("relative min-w-0", contentClassName)}>{children}</div>
      </Panel>
      {/* No tab on an `autoCollapse` page: it would sit over the page's own
          sidebar. Use Ctrl+B or the collapsed-footer strip to show it. */}
      {collapsed && !autoCollapse && !stripShown && (
        <button
          type="button"
          data-app-chrome={appChrome || undefined}
          onClick={() => setCollapsed(false)}
          aria-label="Show sidebar"
          title="Show sidebar (Ctrl+B)"
          style={rail ? { left: SIDEBAR_RAIL_WIDTH } : undefined}
          className={cn(
            "fixed top-1/2 z-40 flex max-md:hidden -translate-y-1/2 items-center justify-center rounded-r-md border border-l-0 border-border bg-background py-3 pl-1 pr-1.5 text-muted-foreground shadow-sm transition-colors hover:bg-accent hover:text-foreground",
            !rail && "left-0",
          )}
        >
          <PanelLeftOpen className="size-4" />
        </button>
      )}
    </Group>
  )

  if (rail === undefined && !hasStrip) return group
  return (
    <div className="flex min-h-screen">
      {rail}
      {stripShown && (
        <nav
          aria-label="Account"
          data-app-chrome={appChrome || undefined}
          data-sidebar-footer-strip
          className="sticky top-0 z-40 flex max-md:hidden h-screen w-14 shrink-0 flex-col items-center justify-end self-start gap-1 border-r border-border bg-muted/40 py-2"
        >
          {collapsedFooter}
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            aria-label="Show sidebar"
            title="Show sidebar (Ctrl+B)"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <PanelLeftOpen className="size-4" />
          </button>
        </nav>
      )}
      {group}
    </div>
  )
}

/** Text fields and rich-text editors, where Ctrl/Cmd+B is bold rather than ours. */
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  return target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']") !== null
}
