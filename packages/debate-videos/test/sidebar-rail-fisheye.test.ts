import { describe, expect, it } from "vitest"

import {
  RAIL_FISHEYE_SCALES,
  railIconFisheyeScale,
} from "../src/ui/layout/sidebar-rail-fisheye"

describe("railIconFisheyeScale", () => {
  it("enlarges the hovered icon most, then nearby neighbors", () => {
    expect(railIconFisheyeScale(0)).toBe(RAIL_FISHEYE_SCALES[0])
    expect(railIconFisheyeScale(1)).toBe(RAIL_FISHEYE_SCALES[1])
    expect(railIconFisheyeScale(2)).toBe(RAIL_FISHEYE_SCALES[2])
    expect(RAIL_FISHEYE_SCALES).toEqual([1.42, 1.22, 1.08])
    expect(RAIL_FISHEYE_SCALES[0]).toBeGreaterThan(RAIL_FISHEYE_SCALES[1])
    expect(RAIL_FISHEYE_SCALES[1]).toBeGreaterThan(RAIL_FISHEYE_SCALES[2])
    expect(RAIL_FISHEYE_SCALES[2]).toBeGreaterThan(1)
    // Stronger than the #3028 curve (1.28 / 1.12 / 1.04).
    expect(RAIL_FISHEYE_SCALES[0]).toBeGreaterThan(1.28)
    expect(RAIL_FISHEYE_SCALES[1]).toBeGreaterThan(1.12)
    expect(RAIL_FISHEYE_SCALES[2]).toBeGreaterThan(1.04)
  })

  it("returns 1 when nothing is nearby or the distance is invalid", () => {
    expect(railIconFisheyeScale(3)).toBe(1)
    expect(railIconFisheyeScale(99)).toBe(1)
    expect(railIconFisheyeScale(-1)).toBe(1)
    expect(railIconFisheyeScale(Number.NaN)).toBe(1)
  })
})
