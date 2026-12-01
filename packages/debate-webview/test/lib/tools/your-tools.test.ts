import { describe, expect, it } from "vitest"

import { buildYourTools } from "../../../src/lib/tools/your-tools"
import { MAX_RECENT_TOOLS } from "../../../src/lib/recentTools"

const catalog = ["/a", "/b", "/c", "/d", "/e", "/f", "/g"].map((href) => ({ href, label: href.slice(1) }))

describe("buildYourTools", () => {
  it("returns empty lists for empty input", () => {
    expect(buildYourTools([], [], catalog)).toEqual({ starred: [], recent: [] })
  })

  it("keeps starred tools in the order they were starred", () => {
    const { starred } = buildYourTools(["/c", "/a", "/b"], [], catalog)
    expect(starred.map((t) => t.href)).toEqual(["/c", "/a", "/b"])
  })

  it("returns the catalog entries themselves", () => {
    const { starred } = buildYourTools(["/a"], [], catalog)
    expect(starred[0]).toBe(catalog[0])
  })

  it("drops hrefs that are no longer in the catalog", () => {
    const result = buildYourTools(["/gone", "/a"], ["/removed", "/b"], catalog)
    expect(result.starred.map((t) => t.href)).toEqual(["/a"])
    expect(result.recent.map((t) => t.href)).toEqual(["/b"])
  })

  it("leaves starred tools out of the recent list", () => {
    const { recent } = buildYourTools(["/b"], ["/b", "/a", "/c"], catalog)
    expect(recent.map((t) => t.href)).toEqual(["/a", "/c"])
  })

  it("shows a tool repeated within one list once", () => {
    const result = buildYourTools(["/a", "/a"], ["/b", "/b", "/c"], catalog)
    expect(result.starred.map((t) => t.href)).toEqual(["/a"])
    expect(result.recent.map((t) => t.href)).toEqual(["/b", "/c"])
  })

  it("caps the recent list at the stored list's own limit by default", () => {
    const { recent } = buildYourTools([], catalog.map((t) => t.href), catalog)
    expect(recent).toHaveLength(MAX_RECENT_TOOLS)
  })

  it("counts the cap after skipping starred and unknown tools", () => {
    const { recent } = buildYourTools(["/a"], ["/a", "/gone", "/b", "/c", "/d"], catalog, { recentLimit: 2 })
    expect(recent.map((t) => t.href)).toEqual(["/b", "/c"])
  })

  it("treats a negative limit as no recent tools", () => {
    expect(buildYourTools([], ["/a"], catalog, { recentLimit: -1 }).recent).toEqual([])
  })

  it("uses the first catalog entry when an href is listed twice", () => {
    const dup = [{ href: "/a", label: "first" }, { href: "/a", label: "second" }]
    expect(buildYourTools(["/a"], [], dup).starred[0].label).toBe("first")
  })
})
