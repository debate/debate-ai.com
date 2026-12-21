/**
 * @fileoverview Keeps the Teamwork secondary sidebar rows in lockstep with
 * the hub's `RESEARCH_WORKSPACE_SECTIONS` (id, label, group, href).
 */

import { describe, expect, it } from "vite-plus/test"
import { RESEARCH_WORKSPACE_SECTIONS } from "../../../src/components/research/ResearchHub"
import {
  TEAMWORK_SIDEBAR_GROUPS,
  TEAMWORK_SIDEBAR_SECTIONS,
  teamworkSectionHref,
  teamworkSidebarGroups,
} from "../../../src/components/layout/app-sidebar/teamwork-sidebar-sections"

describe("TEAMWORK_SIDEBAR_SECTIONS", () => {
  it("lists the four Teamwork groups in hub order", () => {
    expect([...TEAMWORK_SIDEBAR_GROUPS]).toEqual([
      "Team & Research",
      "Round Prep",
      "Coaching",
      "Progress & Rewards",
    ])
  })

  it("mirrors every Research Workspace tab except Practice (moved to the practice app icon)", () => {
    const expectedIds = RESEARCH_WORKSPACE_SECTIONS
      .map((section) => section.id)
      .filter((id) => id !== "practice")
    expect(TEAMWORK_SIDEBAR_SECTIONS.map((section) => section.id)).toEqual(expectedIds)
    for (const hub of RESEARCH_WORKSPACE_SECTIONS) {
      if (hub.id === "practice") continue
      const row = TEAMWORK_SIDEBAR_SECTIONS.find((section) => section.id === hub.id)
      expect(row, hub.id).toBeDefined()
      expect(row!.label).toBe(hub.label)
      expect(row!.group).toBe(hub.group)
      expect(row!.href).toBe(teamworkSectionHref(hub.id))
    }
  })

  it("groups contiguous runs under each heading", () => {
    const groups = teamworkSidebarGroups()
    expect(groups.map((group) => group.label)).toEqual([...TEAMWORK_SIDEBAR_GROUPS])
    expect(groups.flatMap((group) => group.sections.map((section) => section.id))).toEqual(
      TEAMWORK_SIDEBAR_SECTIONS.map((section) => section.id),
    )
  })
})
