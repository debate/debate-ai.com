import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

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
    // Tailwind `flex-wrap` would reintroduce the zoom wrap; allow only `flex-nowrap`.
    expect(source).not.toMatch(/\bflex-wrap\b/)
    expect(source).toMatch(/min-w-0 shrink/)
    expect(source).toMatch(/overflow-x-auto/)
  })
})
