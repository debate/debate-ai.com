/**
 * @fileoverview Dock-matched fisheye scale for the half-collapsed app icon rail.
 *
 * Same curve as the horizontal app dock (`debate-webview` `lib/ui/layout/dock`):
 * scale peaks under the cursor and falls linearly to 1 at `distance` px either
 * side. The rail measures vertical (`clientY`) centres; magnification is a
 * `scale` transform on a visual layer inside a fixed hit box so neighbours do
 * not shove the click target. Peak is capped at 1.6× resting size; the rail
 * targets a milder ~1.36× than the dock's 1.5× so hover feels less aggressive.
 *
 * Pure math lives here so the rail can match the dock without importing
 * `debate-webview` (videos is below webview in the dependency graph).
 *
 * @module ui/layout/sidebar-rail-fisheye
 */

/** Resting width/height of each rail squircle (`size-[44px]`), before magnification. */
export const RAIL_ICON_SIZE = 44

/**
 * Magnified size at the cursor, in px. With {@link RAIL_ICON_SIZE} this is
 * ~1.36× peak — dialed back from the dock's 1.5× so the fisheye feels milder
 * while keeping all 13 rail icons + footer inside standard desktop viewports.
 */
export const RAIL_MAGNIFICATION = 60

/** Falloff radius in px — same default as the dock. */
export const RAIL_DISTANCE = 140

/**
 * Scale for an icon whose centre is `offset` px from the cursor: `peak` at
 * zero, falling linearly to 1 at `distance` either side.
 */
export function scaleAt(offset: number, distance: number, peak: number): number {
  if (!Number.isFinite(offset) || distance <= 0) return 1
  const falloff = 1 - Math.min(Math.abs(offset), distance) / distance
  return 1 + (peak - 1) * falloff
}

/**
 * Peak scale factor for a resting `iconSize` and target magnified size.
 * Never below 1; never above 1.6× resting (dock cap).
 */
export function railPeakScale(
  iconSize: number = RAIL_ICON_SIZE,
  magnification: number = RAIL_MAGNIFICATION,
): number {
  return Math.max(1, Math.min(magnification, iconSize * 1.6) / iconSize)
}

/**
 * The cursor's viewport y, shared by a rail with its icons. `Infinity` means
 * "not over the rail", which puts every icon at rest.
 */
export interface PointerY {
  get(): number
  set(value: number): void
  subscribe(listener: (value: number) => void): () => void
}

/** One observable cursor-y for a rail instance. */
export function createPointerY(): PointerY {
  let value = Number.POSITIVE_INFINITY
  const listeners = new Set<(value: number) => void>()
  return {
    get: () => value,
    set(next) {
      if (next === value) return
      value = next
      for (const listener of listeners) listener(next)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
