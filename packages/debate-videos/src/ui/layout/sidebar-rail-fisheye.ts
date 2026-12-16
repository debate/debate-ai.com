/**
 * @fileoverview Fisheye scale curve for the half-collapsed app icon rail.
 *
 * Hovering a squircle enlarges it; immediate neighbors get a lighter bump so
 * the column reads like a dock, without moving layout (CSS `transform` only).
 * Active left-edge pills stay outside the scaled node so indicators do not
 * stretch with the icon.
 *
 * @module ui/layout/sidebar-rail-fisheye
 */

/** Scale at distance 0 (hovered), 1, and 2 from the hovered icon. */
export const RAIL_FISHEYE_SCALES = [1.42, 1.22, 1.08] as const

/**
 * Transform scale for a rail icon `distance` steps away from the hovered
 * one (0 = hovered). Beyond the curve, or when nothing is hovered, returns 1.
 */
export function railIconFisheyeScale(distance: number): number {
  if (!Number.isFinite(distance) || distance < 0) return 1
  const index = Math.floor(distance)
  return RAIL_FISHEYE_SCALES[index] ?? 1
}
