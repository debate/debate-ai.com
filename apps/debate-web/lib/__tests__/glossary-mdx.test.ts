/**
 * @fileoverview Pins the Glossary MDX page that replaced the React
 * `/practice/glossary` panel: Learn to Debate lists it as a docs page, the
 * letter-jump nav and core terms stay present, and old glossary URLs 308 to
 * `/docs/debate-basics/glossary`.
 *
 * Lives here because debate-help-docs content is asserted from the web app's
 * Vitest project (same pattern as `formats-rules-mdx.test.ts`).
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vite-plus/test"

import nextConfig from "../../next.config.mjs"

const MDX = join(
  __dirname,
  "../../../../packages/platform/debate-help-docs/content/docs/debate-basics/glossary.mdx",
)
const META = join(__dirname, "../../../../packages/platform/debate-help-docs/content/docs/debate-basics/meta.json")
const DICTIONARY = join(__dirname, "../../app/api/dictionary/debate-dictionary.json")

const mdx = readFileSync(MDX, "utf8")

describe("glossary MDX", () => {
  it("is listed in Learn to Debate meta, not as an external /practice/glossary link", () => {
    const meta = JSON.parse(readFileSync(META, "utf8")) as { pages: string[] }
    expect(meta.pages[1]).toBe("glossary")
    expect(meta.pages.some((p) => p.includes("/practice/glossary"))).toBe(false)
  })

  it("opens with a letter jump nav and A–Z section anchors", () => {
    expect(mdx).toContain('aria-label="Glossary letters"')
    expect(mdx).toContain("## A [#a]")
    expect(mdx).toContain("## Z [#z]")
    expect(mdx).toContain('href="#a"')
    expect(mdx).toContain('href="#z"')
  })

  it("includes every term from the debate dictionary JSON", () => {
    const { data } = JSON.parse(readFileSync(DICTIONARY, "utf8")) as {
      data: Array<{ term: string; definition: string }>
    }
    expect(data.length).toBeGreaterThan(200)
    for (const entry of data) {
      expect(mdx, `missing term: ${entry.term}`).toContain(`### ${entry.term}`)
      expect(mdx, `missing definition for: ${entry.term}`).toContain(entry.definition)
    }
  })
})

describe("/practice/glossary redirect", () => {
  it("308s glossary URLs to the debate-basics MDX page", async () => {
    const redirects = await nextConfig.redirects!()
    const glossaryPage = redirects.find(
      (r) => r.source === "/practice/glossary" && r.destination === "/docs/debate-basics/glossary",
    )
    const glossaryQuery = redirects.find((r) => {
      if (r.source !== "/practice/rules" || !Array.isArray(r.has)) return false
      return r.has.some(
        (h: { type?: string; key?: string; value?: string }) =>
          h.key === "section" && h.value === "glossary",
      )
    })
    expect(glossaryPage).toMatchObject({ permanent: true })
    expect(glossaryQuery?.destination).toBe("/docs/debate-basics/glossary")
    expect(glossaryQuery).toMatchObject({ permanent: true })
  })
})
