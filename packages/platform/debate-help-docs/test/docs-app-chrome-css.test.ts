import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vite-plus/test"

const root = import.meta.dirname.replace(/\/test$/, "")
const css = [
  readFileSync(join(root, "styles/docs.css"), "utf8"),
  readFileSync(join(root, "styles/docs-header-toolbar.css"), "utf8"),
].join("\n")

describe("docs.css app chrome", () => {
  it("loads the shared toolbar chip stylesheet", () => {
    const docsCss = readFileSync(join(root, "styles/docs.css"), "utf8")
    expect(docsCss).toMatch(/@import\s+"\.\/docs-header-toolbar\.css"/)
  })

  it("keeps the app sidebar visible when this sheet overrides .hidden", () => {
    expect(css).toMatch(/aside\[data-app-chrome\]:not\(\[data-collapsed\]\)/)
    expect(css).not.toMatch(/aside\[data-app-chrome\]\[data-peek\]/)
    expect(css).toMatch(/display:\s*flex\s*!important/)
  })

  it("keeps the MDX controls in one sticky topbar spanning article + TOC", () => {
    expect(css).toMatch(/#nd-notebook-layout:has\(>\s*#nd-toc\)/)
    expect(css).toMatch(/"sidebar sidebar header header \."/)
    expect(css).toMatch(/"sidebar sidebar main toc \."/)
    expect(css).toMatch(/--fd-header-height:\s*4\.75rem/)
    expect(css).toMatch(/\.docs-header-toolbar\s*\{/)
    expect(css).toMatch(/min-width:\s*3\.35rem/)
    expect(css).toMatch(/padding:\s*0\.4rem 0\.55rem 0\.35rem/)
  })

  it("lays MDX controls in one horizontal topbar row (not a 5×2 TOC grid)", () => {
    expect(css).toMatch(/\.docs-page-tools-stack\s*>\s*\.docs-header-toolbar/)
    expect(css).toMatch(
      /\.docs-page-tools-stack\s*>\s*\.docs-header-toolbar\s*\{[\s\S]*?flex-wrap:\s*nowrap/,
    )
    expect(css).toMatch(/#docs-header-toolbar[\s\S]*?display:\s*contents/)
    expect(css).toMatch(/#docs-header-toolbar\s*>\s*\.docs-header-toolbar[\s\S]*?display:\s*contents/)
    expect(css).not.toMatch(/grid-template-columns:\s*repeat\(5,\s*minmax\(0,\s*1fr\)\)/)
    expect(css).not.toMatch(/grid-template-rows:\s*repeat\(2,\s*auto\)/)
  })

  it("keeps the page-tools row nowrap even when zoom drops under xl (no wrap fallback)", () => {
    expect(css).toMatch(
      /\.docs-header-toolbar\s*\{[\s\S]*?display:\s*flex[\s\S]*?flex-direction:\s*row[\s\S]*?flex-wrap:\s*nowrap/,
    )
    expect(css).toMatch(
      /\.docs-header-toolbar\s*\{[\s\S]*?overflow-x:\s*auto[\s\S]*?overflow-y:\s*visible/,
    )
    expect(css).toMatch(
      /\.docs-header-toolbar\s*\[data-toolbar-item\]\s*\{[\s\S]*?flex:\s*0 1 auto[\s\S]*?min-width:\s*0/,
    )
    // Outside xl: still flatten portal host + collapse trailing flex-1 chrome.
    expect(css).toMatch(
      /#nd-subnav\s*#docs-header-toolbar[\s\S]*?display:\s*contents/,
    )
    expect(css).toMatch(
      /#nd-subnav\s*\[data-header-body\]\s*>\s*\.flex-1:last-child\s*\{[\s\S]*?flex:\s*0 0 auto/,
    )
    expect(css).toMatch(
      /#nd-subnav\s*\[data-header-body\]\s*>\s*\.docs-page-tools-stack\s*>\s*\.docs-header-toolbar\s*\{[\s\S]*?flex-direction:\s*row[\s\S]*?flex-wrap:\s*nowrap/,
    )
    expect(css).toMatch(/\.docs-header-sm-tools\s*\{[\s\S]*?flex-direction:\s*row[\s\S]*?flex-wrap:\s*nowrap/)
    // Open sidepane rail: still one row; scroll instead of wrapping onto a second line.
    const openRail = css.match(
      /#nd-notebook-layout:has\(\[data-docs-tools-sidebar-panel\]:not\(\[hidden\]\)\)\s*>\s*#nd-subnav[\s\S]*?>\s*\.docs-header-toolbar\s*\{([^}]+)\}/,
    )
    expect(openRail?.[1]).toMatch(/flex-wrap:\s*nowrap/)
    expect(openRail?.[1]).toMatch(/overflow-x:\s*auto/)
    expect(openRail?.[1]).not.toMatch(/flex-wrap:\s*wrap/)
  })

  it("opens page-tool panels as a full sidebar under the topbar button row", () => {
    expect(css).toMatch(/\.docs-tools-sidebar-panel/)
    expect(css).toMatch(/data-docs-tools-sidebar-panel/)
    expect(css).toMatch(/grid-area:\s*tools/)
    expect(css).toMatch(/"sidebar sidebar main tools \."/)
    expect(css).toMatch(
      /\.docs-tools-sidebar-panel\s*\{[\s\S]*?height:\s*100%[\s\S]*?max-height:\s*none/,
    )
    expect(css).not.toMatch(/max-height:\s*min\(70vh,\s*40rem\)/)
  })

  it("keeps wheel/touch over the tools sidepane from chaining to the page", () => {
    expect(css).toMatch(
      /\.docs-tools-sidebar-panel\s*\{[\s\S]*?overscroll-behavior:\s*contain/,
    )
    expect(css).toMatch(
      /#nd-notebook-layout:has\(\[data-docs-tools-sidebar-panel\]:not\(\[hidden\]\)\)\s*>\s*#nd-subnav\s*\{[\s\S]*?overscroll-behavior:\s*contain/,
    )
    expect(css).toMatch(
      /\.docs-tools-sidebar[\s\S]*?overscroll-behavior:\s*contain/,
    )
  })

  it("keeps MDX topbar menus from clipping inside the parked header", () => {
    expect(css).toMatch(
      /#nd-notebook-layout:has\(>\s*#nd-toc\)[\s\S]*?>\s*#nd-subnav\s*\[data-header-body\][\s\S]*?overflow:\s*visible/,
    )
    expect(css).toMatch(/#nd-notebook-layout:has\(>\s*#nd-toc\)[\s\S]*?>\s*#nd-subnav[\s\S]*?overflow:\s*visible/)
    // Closed topbar may scroll on x under zoom; y stays visible for menus.
    expect(css).toMatch(/\.docs-header-toolbar\s*\{[\s\S]*?overflow-y:\s*visible/)
    expect(css).toMatch(/width:\s*1\.35rem/)
    expect(css).toMatch(/font-size:\s*0\.6875rem/)
  })
})
