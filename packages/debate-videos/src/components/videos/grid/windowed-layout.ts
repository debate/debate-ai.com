/**
 * Shared windowing knobs for the video grid / list on phone vs desktop.
 * Kept free of React so unit tests can import them without the rankings
 * submodule (VideoGrid pulls that in through team-ranking badges).
 */

/** Phone-width breakpoint shared with the grid's single-column layout. */
export const WINDOWED_MOBILE_MAX_WIDTH = 639

/** How far beyond the viewport a chunk mounts on a wide screen. */
export const MOUNT_MARGIN_DESKTOP = "1500px 0px"

/**
 * Narrow / phone viewports: a 1500px margin kept several off-screen chunks
 * (and their thumbnails) live on older Androids. 400px still prefetches the
 * next screenful without the memory tax.
 */
export const MOUNT_MARGIN_MOBILE = "400px 0px"

/**
 * Slots per windowed chunk on desktop. 60 divides evenly into every column
 * count the grid uses (1–5), so only the last chunk can end on a partial row.
 */
export const GRID_CHUNK_SIZE = 60

/**
 * Phone / single-column: smaller chunks so IntersectionObserver drops work
 * sooner and older WebViews keep fewer thumbnail cards in the DOM.
 */
export const GRID_CHUNK_SIZE_MOBILE = 24

/** Root margin for WindowedChunk's IntersectionObserver. */
export function windowedMountMargin(
  width: number = typeof window !== "undefined" ? window.innerWidth : 1024,
): string {
  return width <= WINDOWED_MOBILE_MAX_WIDTH ? MOUNT_MARGIN_MOBILE : MOUNT_MARGIN_DESKTOP
}

/** Chunk size for the current viewport width. */
export function gridChunkSize(
  width: number = typeof window !== "undefined" ? window.innerWidth : 1024,
): number {
  return width < 640 ? GRID_CHUNK_SIZE_MOBILE : GRID_CHUNK_SIZE
}
