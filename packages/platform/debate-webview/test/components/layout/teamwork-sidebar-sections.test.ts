/**
 * @fileoverview Keeps the Teamwork secondary sidebar rows in lockstep with
 * the hub's `RESEARCH_WORKSPACE_SECTIONS` (id, label, group, href) plus
 * standalone Team & Research routes such as Outlines Market (`/research/market`).
 */

import { describe, expect, it } from "vite-plus/test"
import { RESEARCH_WORKSPACE_SECTIONS } from "../../../src/components/research/ResearchHub"
import {
  TEAMWORK_SIDEBAR_GROUPS,
  TEAMWORK_SIDEBAR_SECTIONS,
  activeTeamworkSidebarSectionId,
  isTeamworkHubSection,
  teamworkSectionHref,
  teamworkSidebarGroups,
} from "../../../src/components/layout/app-sidebar/teamwork-sidebar-sections"

describe("TEAMWORK_SIDEBAR_SECTIONS", () => {
  it("lists the four Teamwork groups in hub order without Practice", () => {
    expect([...TEAMWORK_SIDEBAR_GROUPS]).toEqual([
      "Team & Research",
      "Round Prep",
      "Coaching",
      "Progress & Rewards",
    ])
    expect(TEAMWORK_SIDEBAR_SECTIONS.some((section) => section.id === "practice")).toBe(false)
  })

  it("mirrors every Research Workspace tab (id, label, group, href)", () => {
    const hubRows = TEAMWORK_SIDEBAR_SECTIONS.filter(isTeamworkHubSection)
    expect(hubRows.map((section) => section.id)).toEqual(
      RESEARCH_WORKSPACE_SECTIONS.map((section) => section.id),
    )
    for (const hub of RESEARCH_WORKSPACE_SECTIONS) {
      const row = hubRows.find((section) => section.id === hub.id)
      expect(row, hub.id).toBeDefined()
      expect(row!.label).toBe(hub.label)
      expect(row!.group).toBe(hub.group)
      expect(row!.href).toBe(teamworkSectionHref(hub.id))
    }
  })

  it("lists Outlines Market under Team & Research pointing to /research/market", () => {
    const standalone = TEAMWORK_SIDEBAR_SECTIONS.filter((section) => !isTeamworkHubSection(section))
    expect(standalone.map((section) => ({ id: section.id, group: section.group, label: section.label, href: section.href }))).toEqual([
      {
        id: "market",
        group: "Team & Research",
        label: "Outlines Market",
        href: "/research/market",
      },
    ])
  })

  it("groups contiguous runs under each heading", () => {
    const groups = teamworkSidebarGroups()
    expect(groups.map((group) => group.label)).toEqual([...TEAMWORK_SIDEBAR_GROUPS])
    expect(groups.flatMap((group) => group.sections.map((section) => section.id))).toEqual(
      TEAMWORK_SIDEBAR_SECTIONS.map((section) => section.id),
    )
  })

  it("resolves the active sidebar row from pathname or ?section=", () => {
    expect(activeTeamworkSidebarSectionId("/research", null)).toBe("sprint")
    expect(activeTeamworkSidebarSectionId("/research", "judges")).toBe("judges")
    expect(activeTeamworkSidebarSectionId("/research/market", null)).toBe("market")
    expect(activeTeamworkSidebarSectionId("/research/market/", null)).toBe("market")
    expect(activeTeamworkSidebarSectionId("/research/market/listing-1", null)).toBe("market")
    expect(activeTeamworkSidebarSectionId("/research/market/publishers/ddi", null)).toBe("market")
    expect(activeTeamworkSidebarSectionId("/research/marketing", null)).toBe("sprint")
  })
})
