/**
 * @fileoverview Keeps the Practice secondary sidebar rows in lockstep with
 * the hub's `PRACTICE_DEBATES_SECTIONS` (id, label, group, href).
 */

import { describe, expect, it } from "vite-plus/test"
import { PRACTICE_DEBATES_SECTIONS } from "../../../src/components/practice/PracticeDebates"
import { practiceDebatesHref } from "../../../src/components/practice/practice-debates-sections"
import {
  PRACTICE_SIDEBAR_GROUPS,
  PRACTICE_SIDEBAR_SECTIONS,
  practiceSidebarGroups,
} from "../../../src/components/layout/app-sidebar/practice-sidebar-sections"

describe("PRACTICE_SIDEBAR_SECTIONS", () => {
  it("lists the two Practice groups in hub order", () => {
    expect([...PRACTICE_SIDEBAR_GROUPS]).toEqual(["Practice Debates", "Practice"])
  })

  it("mirrors every Practice hub section (id, label, group, href)", () => {
    expect(PRACTICE_SIDEBAR_SECTIONS.map((section) => section.id)).toEqual(
      PRACTICE_DEBATES_SECTIONS.map((section) => section.id),
    )
    for (const hub of PRACTICE_DEBATES_SECTIONS) {
      const row = PRACTICE_SIDEBAR_SECTIONS.find((section) => section.id === hub.id)
      expect(row, hub.id).toBeDefined()
      expect(row!.label).toBe(hub.label)
      expect(row!.group).toBe(hub.group)
      expect(row!.href).toBe(practiceDebatesHref(hub.id))
    }
  })

  it("groups contiguous runs under each heading", () => {
    const groups = practiceSidebarGroups()
    expect(groups.map((group) => group.label)).toEqual([...PRACTICE_SIDEBAR_GROUPS])
    expect(groups.flatMap((group) => group.sections.map((section) => section.id))).toEqual(
      PRACTICE_SIDEBAR_SECTIONS.map((section) => section.id),
    )
  })
})
