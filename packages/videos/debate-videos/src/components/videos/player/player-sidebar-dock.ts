/**
 * @fileoverview Where the floating video player docks into the app sidebar.
 *
 * By default the persistent player sits in the lower left of the resizable
 * sidebar column (see {@link ResizableSidebarLayout}), so its width tracks
 * the column. A pop-out control — and dragging the title-bar handle — lift it
 * into free-draggable mode over the page. The reader's last choice is kept
 * under {@link PLAYER_DOCKED_KEY}.
 *
 * @module components/videos/player/player-sidebar-dock
 */

/** Element id of the mount point {@link ResizableSidebarLayout} renders. */
export const PERSISTENT_VIDEO_PLAYER_DOCK_ID = "persistent-video-player-dock"

/** localStorage key: `"0"` means the reader popped the player out. */
export const PLAYER_DOCKED_KEY = "persistent-video-player-docked"

/** Whether the player should open docked in the sidebar (default: yes). */
export function readPlayerDocked(): boolean {
  try {
    return localStorage.getItem(PLAYER_DOCKED_KEY) !== "0"
  } catch {
    return true
  }
}

/** Remember whether the player is docked in the sidebar. */
export function writePlayerDocked(docked: boolean): void {
  try {
    if (docked) localStorage.removeItem(PLAYER_DOCKED_KEY)
    else localStorage.setItem(PLAYER_DOCKED_KEY, "0")
  } catch {
    // Private mode or blocked storage: the choice simply isn't remembered.
  }
}

/** The live sidebar dock mount, or `null` when no sidebar column is on screen. */
export function findPlayerSidebarDock(
  root: ParentNode | null | undefined = typeof document === "undefined" ? null : document,
): HTMLElement | null {
  if (!root) return null
  return root.querySelector<HTMLElement>(`#${PERSISTENT_VIDEO_PLAYER_DOCK_ID}`)
}

/**
 * Whether the dock can hold the player right now: it exists, its aside is not
 * collapsed, and it has layout (so a `md:hidden` or `invisible` column does
 * not count).
 */
export function isPlayerSidebarDockAvailable(
  dock: HTMLElement | null = findPlayerSidebarDock(),
): boolean {
  if (!dock) return false
  const aside = dock.closest("aside")
  if (aside?.hasAttribute("data-collapsed")) return false
  // `getClientRects` is empty for `display: none` / zero-size ancestors; the
  // sidebar uses `max-md:hidden` and `data-[collapsed]:invisible`.
  return dock.getClientRects().length > 0
}
