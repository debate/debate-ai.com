/**
 * @fileoverview Pins the Debate AI New York baseline tokens in `app.css` and
 * the matching `theme-debate-ai` blocks in `themes.css`, so a stock neutral
 * shadcn reset cannot land unnoticed.
 */

import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const stylesDir = join(dirname(fileURLToPath(import.meta.url)), "../../src/styles")
const appCss = readFileSync(join(stylesDir, "app.css"), "utf8")
const themesCss = readFileSync(join(stylesDir, "themes.css"), "utf8")

/** Slice the first `:root { … }` / `.dark { … }` block of custom properties. */
function blockAfter(css: string, marker: string): string {
  const start = css.indexOf(marker)
  expect(start).toBeGreaterThanOrEqual(0)
  const open = css.indexOf("{", start)
  const close = css.indexOf("\n}", open)
  return css.slice(open, close)
}

describe("Debate AI New York theme tokens", () => {
  it("brands :root primary/accent/radius/fonts away from stock neutral gray", () => {
    const root = blockAfter(appCss, "\n:root {")
    expect(root).toMatch(/--primary:\s*oklch\([^)]*210\)/)
    expect(root).toMatch(/--accent:\s*oklch\([^)]*55\)/)
    expect(root).toContain("--radius: 0.5rem")
    expect(root).toContain("Plus Jakarta Sans")
    expect(root).toContain("Source Serif 4")
    expect(root).not.toMatch(/--primary:\s*oklch\(0\.205 0 0\)/)
    expect(root).not.toContain("--radius: 0.625rem")
  })

  it("keeps .dark on the same teal/amber family without the stock purple sidebar", () => {
    const dark = blockAfter(appCss, "\n.dark {")
    expect(dark).toMatch(/--primary:\s*oklch\([^)]*195\)/)
    expect(dark).toMatch(/--accent:\s*oklch\([^)]*50\)/)
    expect(dark).toMatch(/--sidebar-primary:\s*oklch\([^)]*195\)/)
    expect(dark).not.toContain("264.376")
  })

  it("ships a theme-debate-ai light/dark pair with the brand teal + amber swatches", () => {
    expect(themesCss).toContain(".theme-debate-ai.light")
    expect(themesCss).toContain(".theme-debate-ai.dark")
    expect(themesCss).toMatch(/\.theme-debate-ai\.light\s*\{[^}]*--primary:\s*#0e7490/s)
    expect(themesCss).toMatch(/\.theme-debate-ai\.light\s*\{[^}]*--accent:\s*#f3e6d0/s)
    expect(themesCss).toMatch(/\.theme-debate-ai\.dark\s*\{[^}]*--primary:\s*#2dd4bf/s)
    expect(themesCss).toContain("--radius: 0.5rem")
  })
})
