/**
 * @fileoverview Whether the reader expanded the icon rail back into the full
 * sidebar, shared by the shell that draws it and the dock that floats beside it.
 *
 * The app's default chrome is a narrow labelled icon rail (`SidebarIconRail`)
 * of the Debate, Research, and Learn apps. Expanding the rail into the wide
 * tree is a session choice (`setSidebarRailExpanded`); it is not written to
 * localStorage — only the fully-hidden preference in `sidebar-collapse.ts`
 * is persisted. The rail itself does not draw an expand control. Editor /
 * `/docs` routes keep a separate secondary column beside the rail for fdocs /
 * document panels.
 *
 * @module ui/layout/sidebar-rail
 */

import { useSyncExternalStore } from "react"

/**
 * Width of the labelled icon rail in px (icon + short label).
 * 80% of the previous 96px column — squircles stay 50px and centred.
 */
export const SIDEBAR_RAIL_WIDTH = 77

let expanded = false
const listeners = new Set<() => void>()

/** True when the reader expanded the rail into the full sidebar. */
export function readSidebarRailExpanded(): boolean {
  return expanded
}

/** Expands (`true`) or collapses (`false`) the rail, for this session. */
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
