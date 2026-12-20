/**
 * @fileoverview Teamwork's Coaching group: section ids, hrefs, and preferred
 * deep-link tabs — pure data, no panel mounts.
 */
import { describe, expect, it } from "vite-plus/test"
import { coachingHref } from "../../../src/components/research/coaching-section-ids"
import { preferredCoachingSection } from "../../../src/components/research/coaching-preferred-section"
import { COACHING_SECTIONS, GROUP_COACHING, isCoachingSectionId } from "../../../src/components/research/coaching-sections"

describe("Teamwork Coaching sections", () => {
  it("lists the former Coach Workspace tools under the Coaching group", () => {
    expect(GROUP_COACHING).toBe("Coaching")
    expect(COACHING_SECTIONS.map((section) => [section.id, section.label])).toEqual([
      ["workspace", "Coach Workspace"],
      ["ai-coach", "AI Coach Mode"],
      ["programs", "Coaching Programs"],
      ["calendar", "Team Calendar"],
      ["materials", "Coach Materials"],
      ["predictions", "Prediction Markets"],
      ["laptopless", "Laptop-less Debating"],
      ["institute", "Debate Institute"],
      ["stickers", "Sticker Shop"],
    ])
    expect(COACHING_SECTIONS.every((section) => section.group === GROUP_COACHING)).toBe(true)
  })

  it("builds Teamwork hrefs for each coaching tab", () => {
    expect(coachingHref("workspace")).toBe("/research?section=workspace")
    expect(coachingHref("ai-coach")).toBe("/research?section=ai-coach")
    expect(isCoachingSectionId("ai-coach")).toBe(true)
    expect(isCoachingSectionId("coverage")).toBe(false)
  })

  it("prefers stage and material deep links", () => {
    const q = (query: string) => new URLSearchParams(query)
    expect(preferredCoachingSection(q("material=mat-1"))).toBe("materials")
    expect(preferredCoachingSection(q("stage=prep"))).toBe("workspace")
    expect(preferredCoachingSection(q("section=practice"))).toBeUndefined()
    expect(preferredCoachingSection(q("stage=practice"))).toBeUndefined()
    expect(preferredCoachingSection(q("stage=nope"), "calendar")).toBe("calendar")
  })
})
