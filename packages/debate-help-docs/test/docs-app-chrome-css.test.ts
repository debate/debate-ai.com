import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const css = readFileSync(
  join(import.meta.dirname.replace(/\/test$/, ""), "styles/docs.css"),
  "utf8",
)

describe("docs.css app chrome", () => {
  it("keeps the app sidebar visible when this sheet overrides .hidden", () => {
    expect(css).toMatch(/aside\[data-app-chrome\]:not\(\[data-collapsed\]\)/)
    expect(css).toMatch(/aside\[data-app-chrome\]\[data-peek\]/)
    expect(css).toMatch(/display:\s*flex\s*!important/)
  })
})
