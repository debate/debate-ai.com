import { describe, expect, it } from "vite-plus/test"
import { mobileSidebarKind } from "../../src/lib/mobile-sidebar"

describe("mobileSidebarKind", () => {
  it("varies the drawer with the view in the centre", () => {
    expect(mobileSidebarKind("/debate")).toBe("own")
    expect(mobileSidebarKind("/debate/some-tournament")).toBe("own")
    // The research agent draws its own sidebar; the toolbar button opens that one.
    expect(mobileSidebarKind("/doc")).toBe("own")
    expect(mobileSidebarKind("/doc/cp-answer-to-states")).toBe("own")
    // Shared Cites keeps the tool tree too, with its panels above it.
    expect(mobileSidebarKind("/research/cards")).toBe("cards")
    expect(mobileSidebarKind("/research/cards/library")).toBe("cards")
    expect(mobileSidebarKind("/research")).toBe("teamwork")
    expect(mobileSidebarKind("/research/market")).toBe("teamwork")
    expect(mobileSidebarKind("/research/market/listing-1")).toBe("teamwork")
    expect(mobileSidebarKind("/practice/debates")).toBe("practice")
    expect(mobileSidebarKind("/research/agents")).toBe("tools")
    expect(mobileSidebarKind("/reason-editor")).toBe("editor")
    expect(mobileSidebarKind("/videos")).toBe("videos")
    expect(mobileSidebarKind("/lectures")).toBe("videos")
    expect(mobileSidebarKind("/coaching")).toBe("tools")
    expect(mobileSidebarKind(null)).toBe("tools")
  })
})
