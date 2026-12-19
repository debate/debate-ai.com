/**
 * @fileoverview Which host controls `DebateFlowPage`'s top bar shows.
 *
 * `SpeechControlsTopBar` is the host slot for `/debate`. The host's
 * `roundActions` belong to an open round or flow only: the start screen has
 * its own header actions (`startScreenActions`), and ebb is a separate editor
 * with its own store. The bar itself is omitted when it would otherwise be
 * empty (desktop round with view and recording controls in the sidebar).
 *
 * @module utils/round-workspace-actions
 */

import type { ReactNode } from "react"

/** What the page is showing, as far as the top bar's host slot cares. */
export interface RoundWorkspaceView {
  /** The pinned ebb Flow tab is the active document. */
  ebbActive: boolean
  /** A database-backed flow (with or without a round) is open. */
  hasOpenFlow: boolean
}

/**
 * The host's `roundActions` while a round or flow is open, else `null`.
 *
 * @param roundActions - The host's controls for the open workspace.
 * @param view - What the page is showing.
 */
export function roundWorkspaceActions(roundActions: ReactNode, view: RoundWorkspaceView): ReactNode {
  return view.hasOpenFlow && !view.ebbActive ? (roundActions ?? null) : null
}
