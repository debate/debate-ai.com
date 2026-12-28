/**
 * @fileoverview Chamber configs cover every Formats & Rules event and keep
 * World Schools distinct from British Parliamentary.
 */
import { describe, expect, it } from "vite-plus/test"

import {
  FORMAT_CHAMBER_IDS,
  FORMAT_CHAMBERS,
  chamberSeats,
  clampStepIndex,
  speakingMinutes,
} from "../components/guides/format-chamber-data"

describe("format chamber configs", () => {
  it("covers every format listed on the Formats & Rules page", () => {
    expect(FORMAT_CHAMBER_IDS).toEqual([
      "policy",
      "lincoln-douglas",
      "public-forum",
      "congress",
      "big-questions",
      "world-schools",
      "british-parliamentary",
    ])
    for (const id of FORMAT_CHAMBER_IDS) {
      expect(FORMAT_CHAMBERS[id].steps.length).toBeGreaterThan(4)
      expect(FORMAT_CHAMBERS[id].sides.length).toBeGreaterThan(1)
    }
  })

  it("keeps World Schools as two teams of three with reverse replies", () => {
    const ws = FORMAT_CHAMBERS["world-schools"]
    expect(ws.layout).toBe("two-bench")
    expect(ws.sides.map((side) => side.id)).toEqual(["prop", "opp"])
    expect(ws.steps.map((step) => step.chipLabel)).toEqual([
      "1st Prop",
      "1st Opp",
      "2nd Prop",
      "2nd Opp",
      "3rd Prop",
      "3rd Opp",
      "Opp Reply",
      "Prop Reply",
    ])
    expect(speakingMinutes(ws)).toBe(56)
    expect(ws.reverseNote).toMatch(/reverses/i)
    expect(ws.steps[6]?.rules.some((rule) => /no POIs/i.test(rule))).toBe(true)
    expect(ws.steps[0]?.rules.some((rule) => /minutes 1 and 7/i.test(rule))).toBe(true)
  })

  it("keeps British Parliamentary as four teams of two with no replies", () => {
    const bp = FORMAT_CHAMBERS["british-parliamentary"]
    expect(bp.layout).toBe("bp")
    expect(bp.sides).toHaveLength(4)
    expect(bp.steps).toHaveLength(8)
    expect(bp.steps.every((step) => step.minutes === 7)).toBe(true)
    expect(bp.steps.some((step) => /reply/i.test(step.name))).toBe(false)
    expect(chamberSeats(bp)).toHaveLength(8)
    expect(chamberSeats(FORMAT_CHAMBERS.policy).map((seat) => seat.chipLabel)).toEqual([
      "1AC",
      "1NC",
      "2AC",
      "2NC",
      "1NR",
      "1AR",
      "2NR",
      "2AR",
    ])
  })

  it("clamps step indexes to the speech list", () => {
    expect(clampStepIndex(-2, 8)).toBe(0)
    expect(clampStepIndex(3, 8)).toBe(3)
    expect(clampStepIndex(99, 8)).toBe(7)
  })
})
