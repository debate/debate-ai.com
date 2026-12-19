import { describe, expect, it } from "vite-plus/test"
import { isTeamworkHubPath, TEAMWORK_HUB_ROUTE } from "../../src/lib/teamwork-hub-path"

describe("isTeamworkHubPath", () => {
  it("matches the Teamwork hub exactly", () => {
    expect(TEAMWORK_HUB_ROUTE).toBe("/research")
    expect(isTeamworkHubPath("/research")).toBe(true)
    expect(isTeamworkHubPath("/research/")).toBe(true)
    expect(isTeamworkHubPath("/research?section=sprint")).toBe(true)
  })

  it("rejects sibling Research routes and empty paths", () => {
    expect(isTeamworkHubPath("/research/cards")).toBe(false)
    expect(isTeamworkHubPath("/research/agents")).toBe(false)
    expect(isTeamworkHubPath("/research/docs")).toBe(false)
    expect(isTeamworkHubPath("/research/team")).toBe(false)
    expect(isTeamworkHubPath("/coaching")).toBe(false)
    expect(isTeamworkHubPath(null)).toBe(false)
    expect(isTeamworkHubPath(undefined)).toBe(false)
  })
})
