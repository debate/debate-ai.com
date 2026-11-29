import { isEditorPathname } from "@debate-ai/reason-docs/lib/reason-docs/route-selection"

import { hasEmbeddedDock, hostsOwnSidebarDock } from "../sidebar-routes"

/**
 * Whether `CategoryDock` hides its fixed top-left (md+) instance on `pathname`.
 *
 * Debate Editor never gets it: its app sidebar is the icon rail, and the dock
 * the editor needs is the embedded one at the top of its own sidebar column.
 * The floating pill used to sit over that column on personal-file addresses
 * (`/<username>/<path>`, which no tool-tree entry names, so `hasEmbeddedDock`
 * said false) and whenever the column was hidden or peeking.
 *
 * Elsewhere the floating dock is suppressed only where a sidebar-hosted one is
 * already on screen — unless the reader hid the app sidebar, which takes its
 * dock with it. The phone's bottom bar is a separate instance and unaffected.
 */
export function suppressesFloatingDesktopDock(
  pathname: string | null | undefined,
  sidebarCollapsed: boolean,
): boolean {
  if (isEditorPathname(pathname)) return true
  if (hostsOwnSidebarDock(pathname)) return true
  return !sidebarCollapsed && hasEmbeddedDock(pathname)
}
