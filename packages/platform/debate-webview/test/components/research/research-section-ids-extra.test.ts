import { describe, expect, it } from "vite-plus/test"

import {
  researchHref,
  researchSectionForTeamSection,
  teamResearchHref,
} from "../../../src/components/research/research-section-ids"

describe("research section ids", () => {
  it("maps each team research section onto its research section", () => {
    expect(researchSectionForTeamSection("prep-room")).toBe("sprint")
    expect(researchSectionForTeamSection("reviews")).toBe("review")
    expect(researchSectionForTeamSection("inbox")).toBe("routing")
    expect(researchSectionForTeamSection("contributions")).toBe("rewards")
    expect(researchSectionForTeamSection("brainstorm")).toBe("sprint")
    expect(researchSectionForTeamSection("coverage")).toBe("coverage")
    expect(researchSectionForTeamSection("level")).toBe("level")
  })

  it("returns null for a missing, empty or unknown section, including inherited object keys", () => {
    expect(researchSectionForTeamSection(null)).toBeNull()
    expect(researchSectionForTeamSection(undefined)).toBeNull()
    expect(researchSectionForTeamSection("")).toBeNull()
    expect(researchSectionForTeamSection("nope")).toBeNull()
    expect(researchSectionForTeamSection("toString")).toBeNull()
  })

  it("builds research links directly and through the team mapping", () => {
    expect(researchHref("quests")).toBe("/research?section=quests")
    expect(teamResearchHref("reviews")).toBe("/research?section=review")
    expect(teamResearchHref("prep-room")).toBe("/research?section=sprint")
  })
})
