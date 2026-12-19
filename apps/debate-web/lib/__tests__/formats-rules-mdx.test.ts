/**
 * @fileoverview Pins the Formats & Rules MDX page that replaced the React
 * `/practice/rules` guide: World Schools stays apart from Parliamentary / BP,
 * each keeps its own anchor, and the three Parliamentary styles live only in
 * the Parli section. Also checks the permanent redirect from `/practice/rules`.
 *
 * Lives here because debate-help-docs content is asserted from the web app's
 * Vitest project (same pattern as `docs-moved-anchors.test.ts`).
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vite-plus/test"

import nextConfig from "../../next.config.mjs"

const MDX = join(
  __dirname,
  "../../../../packages/platform/debate-help-docs/content/docs/debate-basics/formats-rules.mdx",
)
const META = join(__dirname, "../../../../packages/platform/debate-help-docs/content/docs/debate-basics/meta.json")

const mdx = readFileSync(MDX, "utf8")

describe("formats-rules MDX", () => {
  it("lists World Schools and Parliamentary / BP as separate format cards", () => {
    expect(mdx).toContain('title="World Schools"')
    expect(mdx).toContain('title="Parliamentary / BP"')
    expect(mdx).not.toContain("World Schools / Parliamentary / BP")
  })

  it("gives World Schools and Parli / BP separate FormatRules blocks with anchors", () => {
    expect(mdx).toContain('id="world-schools"')
    expect(mdx).toContain('id="parliamentary"')
    expect(mdx).toContain('title="World Schools"')
    expect(mdx).toContain('title="Parliamentary & British Parliamentary (Parli)"')
    expect(mdx).not.toContain("World Schools, Parliamentary & British Parliamentary")
  })

  it("keeps Parliamentary and BP rules out of World Schools, and the reverse", () => {
    const worldSchools = mdx.slice(mdx.indexOf('id="world-schools"'), mdx.indexOf('id="parliamentary"'))
    const parli = mdx.slice(mdx.indexOf('id="parliamentary"'))
    expect(worldSchools).toContain("In World Schools, points of information")
    expect(worldSchools).not.toContain("In BP, closing teams")
    expect(worldSchools).not.toContain("British Parliamentary")
    expect(parli).toContain("In BP, closing teams")
    expect(parli).not.toContain("In World Schools, points of information")
  })

  it("describes American, British and Asian Parliamentary only in the Parli section", () => {
    const styles = ["American Parliamentary", "British Parliamentary", "Asian Parliamentary"]
    const parli = mdx.slice(mdx.indexOf('id="parliamentary"'))
    const worldSchools = mdx.slice(mdx.indexOf('id="world-schools"'), mdx.indexOf('id="parliamentary"'))
    for (const style of styles) {
      expect(parli).toContain(`title="${style}"`)
      expect(worldSchools).not.toContain(style)
    }
    for (const label of ["**Teams:**", "**Speakers:**", "**Speeches:**", "**Time & prep:**"]) {
      expect(parli.split(label).length - 1).toBeGreaterThanOrEqual(3)
    }
    expect(parli).toContain("vary by circuit")
  })

  it("is listed first in the Learn to Debate meta, not as an external /practice/rules link", () => {
    const meta = JSON.parse(readFileSync(META, "utf8")) as { title: string; pages: string[] }
    expect(meta.title).toBe("Learn to Debate")
    expect(meta.pages[0]).toBe("formats-rules")
    expect(meta.pages.some((p) => p.includes("/practice/rules"))).toBe(false)
  })
})

describe("/practice/rules redirect", () => {
  it("308s to the debate-basics MDX page, after the glossary query redirect", async () => {
    const redirects = await nextConfig.redirects!()
    const glossary = redirects.find((r) => {
      if (r.source !== "/practice/rules" || !Array.isArray(r.has)) return false
      return r.has.some(
        (h: { type?: string; key?: string; value?: string }) =>
          h.key === "section" && h.value === "glossary",
      )
    })
    const rules = redirects.find(
      (r) => r.source === "/practice/rules" && r.destination === "/docs/debate-basics/formats-rules",
    )
    expect(glossary?.destination).toBe("/docs/debate-basics/glossary")
    expect(rules).toMatchObject({ permanent: true })
    expect(redirects.indexOf(glossary!)).toBeLessThan(redirects.indexOf(rules!))
  })
})
