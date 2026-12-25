import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vite-plus/test"

const source = readFileSync(
  join(
    import.meta.dirname.replace(/\/test$/, ""),
    "components/fumadocs/layout/header-toolbar.tsx",
  ),
  "utf8",
)

describe("HeaderToolbar single-row packing", () => {
  it("uses flex-nowrap (never flex-wrap) on every docs toolbar row", () => {
    expect(source).toMatch(/flex-nowrap/)
    expect(source).toMatch(/flex-row/)
    // Tailwind `flex-wrap` would reintroduce the zoom wrap; allow only `flex-nowrap`.
    expect(source).not.toMatch(/\bflex-wrap\b/)
    expect(source).toMatch(/min-w-0 shrink/)
    expect(source).toMatch(/overflow-x-auto/)
  })

  it("wraps narrow Search + Appearance icons in a nowrap horizontal group", () => {
    expect(source).toMatch(/docs-header-sm-tools/)
    expect(source).toMatch(/function SearchWithThemesIcon[\s\S]*docs-header-sm-tools/)
    expect(source).toMatch(/function SearchWithThemesSlot[\s\S]*docs-header-sm-tools/)
    // Fragments would let a column parent stack Appearance above Search.
    const iconBody = source.match(
      /export function SearchWithThemesIcon\([^)]*\)\s*\{([\s\S]*?)\n\}/,
    )?.[1]
    expect(iconBody).toBeTruthy()
    expect(iconBody).not.toMatch(/<>/)
    expect(iconBody).toMatch(/docs-header-sm-tools/)
  })

  it("keeps the inline tools-sidebar host visible at every width", () => {
    // Shared Cites stays inline on desktop (no #docs-header-toolbar slot).
    // `lg:hidden` on that host would portal Marks / Ask AI panels into a
    // display:none node.
    const inline = source.match(
      /if \(host === 'inline'\) \{([\s\S]*?)\n  \}/,
    )?.[1]
    expect(inline).toBeTruthy()
    expect(inline).toMatch(/<DocsToolsSidebarHost\s*\/>/)
    expect(inline).not.toMatch(/<DocsToolsSidebarHost[^>]*lg:hidden/)
  })
})
