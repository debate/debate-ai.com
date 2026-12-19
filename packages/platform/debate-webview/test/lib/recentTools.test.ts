import { describe, expect, it } from "vite-plus/test"

import {
  applyRecentToolOp,
  MAX_RECENT_TOOLS,
  normalizeRecentToolOpPatch,
  parseRecentTools,
  pushRecentTool,
  resolveRecentTools,
  serializeRecentTools,
} from "../../src/lib/recentTools"
import type { Tool } from "../../src/routes/tools/tool-groups"

function stubTool(href: string, label: string): Tool {
  return { href, label, description: "", icon: (() => null) as unknown as Tool["icon"] }
}

describe("pushRecentTool", () => {
  it("adds a new href to the front of an empty list", () => {
    expect(pushRecentTool([], "/reason-editor")).toEqual(["/reason-editor"])
  })

  it("moves an already-present href to the front instead of duplicating it", () => {
    expect(pushRecentTool(["/tools", "/reason-editor", "/practice/drills"], "/practice/drills")).toEqual([
      "/practice/drills",
      "/tools",
      "/reason-editor",
    ])
  })

  it("returns the same array reference when the href is already most recent", () => {
    const current = ["/reason-editor", "/tools"]
    expect(pushRecentTool(current, "/reason-editor")).toBe(current)
  })

  it("caps the list at MAX_RECENT_TOOLS, dropping the oldest entries", () => {
    const current = Array.from({ length: MAX_RECENT_TOOLS }, (_, i) => `/tool-${i}`)
    const next = pushRecentTool(current, "/new-tool")
    expect(next).toHaveLength(MAX_RECENT_TOOLS)
    expect(next[0]).toBe("/new-tool")
    expect(next).not.toContain(`/tool-${MAX_RECENT_TOOLS - 1}`)
  })

  it("ignores an invalid href, returning the list unchanged", () => {
    const current = ["/tools"]
    expect(pushRecentTool(current, "https://example.com/tools")).toBe(current)
    expect(pushRecentTool(current, "")).toBe(current)
  })
})

describe("parseRecentTools", () => {
  it("returns an empty list for null/empty input", () => {
    expect(parseRecentTools(null)).toEqual([])
    expect(parseRecentTools("")).toEqual([])
  })

  it("returns an empty list for malformed JSON", () => {
    expect(parseRecentTools("{not json")).toEqual([])
  })

  it("returns an empty list when the parsed value isn't an array", () => {
    expect(parseRecentTools(JSON.stringify({ href: "/tools" }))).toEqual([])
  })

  it("filters out invalid hrefs while keeping valid ones", () => {
    expect(parseRecentTools(JSON.stringify(["/tools", "javascript:alert(1)", "/practice/drills"]))).toEqual([
      "/tools",
      "/practice/drills",
    ])
  })

  it("caps the parsed list at MAX_RECENT_TOOLS", () => {
    const tooMany = Array.from({ length: MAX_RECENT_TOOLS + 3 }, (_, i) => `/tool-${i}`)
    expect(parseRecentTools(JSON.stringify(tooMany))).toHaveLength(MAX_RECENT_TOOLS)
  })
})

describe("serializeRecentTools", () => {
  it("serializes a non-empty list as JSON", () => {
    expect(serializeRecentTools(["/tools", "/practice/drills"])).toBe(JSON.stringify(["/tools", "/practice/drills"]))
  })

  it("serializes an empty list as null", () => {
    expect(serializeRecentTools([])).toBeNull()
  })
})

describe("applyRecentToolOp", () => {
  it("behaves identically to pushRecentTool", () => {
    const current = ["/tools", "/reason-editor"]
    expect(applyRecentToolOp(current, { recordRecentTool: "/practice/drills" })).toEqual(
      pushRecentTool(current, "/practice/drills"),
    )
  })

  it("ignores an invalid href, returning the list unchanged", () => {
    const current = ["/tools"]
    expect(applyRecentToolOp(current, { recordRecentTool: "not-a-path" })).toBe(current)
  })
})

describe("normalizeRecentToolOpPatch", () => {
  it("accepts a valid recordRecentTool op", () => {
    expect(normalizeRecentToolOpPatch({ recordRecentTool: "/tools" })).toEqual({
      valid: { recordRecentTool: "/tools" },
      errors: [],
    })
  })

  it("returns no valid op and no errors when the field is absent", () => {
    expect(normalizeRecentToolOpPatch({ debateStyle: 1 })).toEqual({ valid: {}, errors: [] })
  })

  it("rejects a malformed recordRecentTool value", () => {
    const result = normalizeRecentToolOpPatch({ recordRecentTool: "https://example.com/tools" })
    expect(result.valid).toEqual({})
    expect(result.errors).toHaveLength(1)
  })

  it.each([null, undefined, "not an object", 5, ["array"]])("rejects a non-object body %p", (body) => {
    const result = normalizeRecentToolOpPatch(body)
    expect(result.valid).toEqual({})
    expect(result.errors).toHaveLength(1)
  })
})

describe("resolveRecentTools", () => {
  const reasonEditor = stubTool("/reason-editor", "Reason Editor")
  const drills = stubTool("/practice/drills", "Practice Drills")
  const catalog = [reasonEditor, drills]

  it("resolves hrefs to their catalog tools, preserving recency order", () => {
    expect(resolveRecentTools(["/practice/drills", "/reason-editor"], catalog)).toEqual([drills, reasonEditor])
  })

  it("drops an href whose tool was renamed or removed from the catalog", () => {
    expect(resolveRecentTools(["/reason-editor", "/removed-tool"], catalog)).toEqual([reasonEditor])
  })

  it("returns an empty list for an empty recent list", () => {
    expect(resolveRecentTools([], catalog)).toEqual([])
  })
})
