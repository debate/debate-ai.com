import { describe, expect, it } from "vite-plus/test"
import {
  isTeamworkHubPath,
  TEAMWORK_HUB_ROUTE,
  TEAMWORK_MARKET_ROUTE,
} from "../../src/lib/teamwork-hub-path"

describe("isTeamworkHubPath", () => {
  it("matches the Teamwork hub and Outlines Market routes", () => {
    expect(TEAMWORK_HUB_ROUTE).toBe("/research")
    expect(TEAMWORK_MARKET_ROUTE).toBe("/research/market")
    expect(isTeamworkHubPath("/research")).toBe(true)
    expect(isTeamworkHubPath("/research/")).toBe(true)
    expect(isTeamworkHubPath("/research?section=sprint")).toBe(true)
    expect(isTeamworkHubPath("/research/market")).toBe(true)
    expect(isTeamworkHubPath("/research/market/")).toBe(true)
    expect(isTeamworkHubPath("/research/market/listing-1")).toBe(true)
    expect(isTeamworkHubPath("/research/market/publishers/ddi")).toBe(true)
  })

  it("rejects sibling Research routes and empty paths", () => {
    expect(isTeamworkHubPath("/research/cards")).toBe(false)
    expect(isTeamworkHubPath("/research/agents")).toBe(false)
    expect(isTeamworkHubPath("/research/docs")).toBe(false)
    expect(isTeamworkHubPath("/research/team")).toBe(false)
    expect(isTeamworkHubPath("/research/marketing")).toBe(false)
    expect(isTeamworkHubPath("/coaching")).toBe(false)
    expect(isTeamworkHubPath(null)).toBe(false)
    expect(isTeamworkHubPath(undefined)).toBe(false)
  })
})
