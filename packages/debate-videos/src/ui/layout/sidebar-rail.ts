/**
 * @fileoverview Whether the reader expanded the icon rail back into the full
 * sidebar, shared by the shell that draws it and the dock that floats beside it.
 *
 * Where a page carries its own wide sidebar (the Debate Editor's files), the
 * app's sidebar is a narrow icon rail (`SidebarIconRail`) instead of the wide
 * column. The rail's expand button flips it back. This is a choice for the
 * page alone and is not remembered: it lives in memory, and the shell resets
 * it whenever the page changes, so the editor always opens with the rail.
 * It is separate from `sidebar-collapse.ts`, whose choice (hide the wide
 * column entirely) is app-wide, stored, and still applies beside the rail.
 *
 * @module ui/layout/sidebar-rail
 */

import { useSyncExternalStore } from "react"

/** Width of the icon rail in px (Tailwind `w-14`). */
export const SIDEBAR_RAIL_WIDTH = 56

let expanded = false
const listeners = new Set<() => void>()

/** True when the reader expanded the rail into the full sidebar. */
export function readSidebarRailExpanded(): boolean {
  return expanded
}

/** Expands (`true`) or collapses (`false`) the rail, for this page. */
export function setSidebarRailExpanded(next: boolean): void {
  if (expanded === next) return
  expanded = next
  for (const listener of listeners) listener()
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

/** The current expanded choice. The server always sees the rail. */
export function useSidebarRailExpanded(): boolean {
  return useSyncExternalStore(subscribe, readSidebarRailExpanded, () => false)
}
