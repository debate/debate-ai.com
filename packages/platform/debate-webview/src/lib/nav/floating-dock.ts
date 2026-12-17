import { isEditorPathname } from "@debate-ai/reason-docs/lib/reason-docs/route-selection"
import {
  hasEmbeddedDock,
  hostsOwnSidebarDock,
  isGenericToolSidebarRoute,
  isVideoLibraryPath,
  ownsItsLayout,
} from "../sidebar-routes"
import { isDocsPath } from "../layout/frame-navigation"
import { showsReasonDocsPanels } from "@debate-ai/reason-docs/lib/reason-docs/sidebar-routes"

/**
 * Whether `CategoryDock` hides its fixed top-left (md+) instance on `pathname`.
 *
 * While the half-collapsed icon rail is on screen it is the site's primary
 * nav, so the floating dock stays hidden rather than stacking on top of it.
 * Debate Editor never gets the floating dock either: its app sidebar is the
 * icon rail (and the dock the editor needs is the embedded one at the top of
 * its own sidebar column). The floating pill used to sit over that column on
 * personal-file addresses (`/<username>/<path>`, which no tool-tree entry
 * names, so `hasEmbeddedDock` said false) and whenever the column was hidden.
 *
 * Elsewhere the floating dock is suppressed only where a sidebar-hosted one is
 * already on screen — unless the reader hid the app sidebar, which takes its
 * dock with it. The phone's bottom bar is a separate instance and unaffected.
 */
export function suppressesFloatingDesktopDock(
  pathname: string | null | undefined,
  sidebarCollapsed: boolean,
  /** True while the labelled icon rail is the visible chrome (not expanded). */
  iconRailVisible = false,
): boolean {
  if (iconRailVisible) return true
  if (isEditorPathname(pathname)) return true
  if (hostsOwnSidebarDock(pathname)) return true
  return !sidebarCollapsed && hasEmbeddedDock(pathname)
}

/**
 * Routes that mount the labelled icon rail (or the video library's twin of
 * it). Used with {@link suppressesFloatingDesktopDock} so the floating dock
 * does not sit over the rail when the rail is the default chrome.
 */
export function showsAppIconRailChrome(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  if (isDocsPath(pathname)) return true
  if (isEditorPathname(pathname)) return true
  if (showsReasonDocsPanels(pathname)) return true
  if (ownsItsLayout(pathname)) return true
  if (isVideoLibraryPath(pathname)) return true
  return isGenericToolSidebarRoute(pathname)
}
