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

  it("parks the MDX topbar two grid rows above the right TOC sidebar", () => {
    expect(css).toMatch(/#nd-notebook-layout:has\(>\s*#nd-toc\)/)
    expect(css).toMatch(/"sidebar sidebar main header \."/)
    expect(css).toMatch(/"sidebar sidebar main toc \."/)
    expect(css).toMatch(/--fd-header-height:\s*7rem/)
    expect(css).toMatch(/\.docs-header-toolbar\s*\{/)
    expect(css).toMatch(/min-width:\s*3\.35rem/)
    expect(css).toMatch(/padding:\s*0\.4rem 0\.55rem 0\.35rem/)
  })

  it("keeps MDX topbar menus from clipping inside the parked header", () => {
    expect(css).toMatch(
      /#nd-notebook-layout:has\(>\s*#nd-toc\)\s*>\s*#nd-subnav\s*\[data-header-body\][\s\S]*?overflow:\s*visible/,
    )
    expect(css).toMatch(/#nd-notebook-layout:has\(>\s*#nd-toc\)\s*>\s*#nd-subnav[\s\S]*?overflow:\s*visible/)
    expect(css).toMatch(/\.docs-header-toolbar\s*\{[\s\S]*?overflow:\s*visible/)
    expect(css).toMatch(/width:\s*1\.35rem/)
    expect(css).toMatch(/font-size:\s*0\.6875rem/)
    expect(css).toMatch(/gap:\s*0\.35rem/)
  })
})
