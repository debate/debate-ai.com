import { describe, expect, it } from "vite-plus/test"

import { managesOwnDockClearance } from "../../../src/lib/layout/dock-clearance"

describe("managesOwnDockClearance", () => {
  it("is true for the settings page, with or without a trailing slash", () => {
    expect(managesOwnDockClearance("/settings")).toBe(true)
    expect(managesOwnDockClearance("/settings/")).toBe(true)
  })

  it("is false for every other page", () => {
    expect(managesOwnDockClearance("/")).toBe(false)
    expect(managesOwnDockClearance("/debate")).toBe(false)
    expect(managesOwnDockClearance("/settings/editor-panel")).toBe(false)
    expect(managesOwnDockClearance("/settingsfoo")).toBe(false)
    expect(managesOwnDockClearance(null)).toBe(false)
    expect(managesOwnDockClearance(undefined)).toBe(false)
  })
})
