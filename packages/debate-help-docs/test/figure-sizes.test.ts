import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const root = import.meta.dirname.replace(/\/test$/, "")
const read = (rel: string) => readFileSync(join(root, rel), "utf8")

const COVER_PAGES = [
  "content/docs/journal/critiques/index.mdx",
  "content/docs/journal/critical-theory/index.mdx",
  "content/docs/journal/intrinsicness/index.mdx",
  "content/docs/journal/activism/index.mdx",
  "content/docs/journal/collective-consciousness/index.mdx",
]

describe("journal figure sizes", () => {
  it("caps docs images without forcing every img to 800px", () => {
    const css = read("styles/docs.css")
    const proseImg = css.match(/\.prose img\s*{[^}]*}/)?.[0]
    expect(proseImg).toMatch(/max-width:\s*min\(100%,\s*800px\)/)
    expect(proseImg).not.toMatch(/(?<![\w-])width:\s*min\(100%,\s*800px\)/)
  })

  it("sizes Synergy Slayer figure banners to 800px, excluding cover emblems", () => {
    const banner = read("styles/docs.css").match(
      /\.synergy-slayer-doc img:not\(\[data-figure-width\]\)\s*{[^}]*}/,
    )?.[0]
    expect(banner).toMatch(/(?<![\w-])width:\s*min\(100%,\s*800px\)/)
  })

  it.each(COVER_PAGES)("shows the Figure 1 cover image of %s at 200px", (page) => {
    const mdx = read(page)
    expect(mdx).toMatch(/data-figure-width="200"/)
    expect(mdx).toMatch(/style=\{\{ width: '200px'/)
    expect(mdx).not.toMatch(/data-figure-width="800"/)
  })

  it("lets the journal landing images use the full 800px", () => {
    const mdx = read("content/docs/journal/index.mdx")
    expect(mdx).not.toContain("40rem")
    expect(mdx.match(/maxWidth: '800px'/g)).toHaveLength(2)
  })
})
