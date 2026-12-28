/**
 * @fileoverview Which sidebar the dock's mobile sidebar button opens.
 *
 * Every app view has a sidebar of its own on desktop; below `md` it is hidden,
 * so the bottom dock's first button brings it up. What opens depends on the
 * view in the centre — the same split `AppSidebarShell` and the `/videos` page
 * make on desktop, as a pure function so it can be tested without rendering.
 *
 * @module lib/mobile-sidebar
 */

import { isVideoLibraryPath, ownsItsLayout } from "@debate-ai/videos"
import {
  isCardsWorkspacePath,
  showsReasonDocsPanels,
} from "@debate-ai/reason-docs/lib/reason-docs/sidebar-routes"
import { isPracticeHubPath } from "./practice-hub-path"
import { isTeamworkHubPath } from "./teamwork-hub-path"

/** Window event a view that owns its sidebar (`/debate`) listens for. */
export { OPEN_OWN_SIDEBAR_EVENT } from "@debate-ai/qwksearch/lib/open-sidebar-event"

export type MobileSidebarKind =
  /** The view draws its own sidebar; the dock only asks it to open. */
  | "own"
  /** `/reason-editor` (and topic/personal doc paths): document panels alone, no tool tree. */
  | "editor"
  /** `/research/cards`: document panels stacked above the tool tree. */
  | "cards"
  /** `/research` Teamwork hub: section list instead of the library tree. */
  | "teamwork"
  /** `/practice/debates` Practice hub: section list instead of the library tree. */
  | "practice"
  /** The video library: video links above the tool tree. */
  | "videos"
  /** Every other view: the tool tree and footer. */
  | "tools"

export function mobileSidebarKind(pathname: string | null | undefined): MobileSidebarKind {
  if (!pathname) return "tools"
  if (ownsItsLayout(pathname)) return "own"
  if (isCardsWorkspacePath(pathname)) return "cards"
  if (isTeamworkHubPath(pathname)) return "teamwork"
  if (isPracticeHubPath(pathname)) return "practice"
  if (showsReasonDocsPanels(pathname)) return "editor"
  if (isVideoLibraryPath(pathname)) return "videos"
  return "tools"
}
