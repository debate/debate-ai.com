import { describe, expect, it } from "vite-plus/test"

import {
  RAIL_DISTANCE,
  RAIL_ICON_SIZE,
  RAIL_MAGNIFICATION,
  createPointerY,
  railPeakScale,
  scaleAt,
} from "../src/ui/layout/sidebar-rail-fisheye"

describe("scaleAt", () => {
  it("peaks under the cursor and falls off linearly with distance", () => {
    // Same curve the dock uses: peak 1.5, distance 100, offset 50 → 1.25.
    expect(scaleAt(0, 100, 1.5)).toBeCloseTo(1.5, 5)
    expect(scaleAt(50, 100, 1.5)).toBeCloseTo(1 + 0.5 * (1 - 50 / 100), 5)
    expect(scaleAt(-50, 100, 1.5)).toBeCloseTo(1.25, 5)
    expect(scaleAt(100, 100, 1.5)).toBe(1)
    expect(scaleAt(200, 100, 1.5)).toBe(1)
  })

  it("returns 1 for invalid offset or distance", () => {
    expect(scaleAt(Number.POSITIVE_INFINITY, 100, 1.5)).toBe(1)
    expect(scaleAt(Number.NaN, 100, 1.5)).toBe(1)
    expect(scaleAt(0, 0, 1.5)).toBe(1)
    expect(scaleAt(0, -10, 1.5)).toBe(1)
  })
})

describe("railPeakScale", () => {
  it("uses a milder ~1.36× peak than the dock and keeps the 1.6× cap", () => {
    expect(railPeakScale(RAIL_ICON_SIZE, RAIL_MAGNIFICATION)).toBeCloseTo(60 / 44, 5)
    expect(RAIL_ICON_SIZE).toBe(44)
    expect(RAIL_MAGNIFICATION).toBe(60)
    expect(RAIL_DISTANCE).toBe(140)
    expect(railPeakScale(40, 400)).toBeCloseTo(1.6, 5)
    expect(railPeakScale(40, 10)).toBe(1)
  })
})

describe("createPointerY", () => {
  it("notifies subscribers when the cursor y changes", () => {
    const pointer = createPointerY()
    const seen: number[] = []
    const stop = pointer.subscribe((y) => seen.push(y))
    expect(pointer.get()).toBe(Number.POSITIVE_INFINITY)
    pointer.set(120)
    pointer.set(120)
    pointer.set(200)
    stop()
    pointer.set(300)
    expect(seen).toEqual([120, 200])
  })
})
