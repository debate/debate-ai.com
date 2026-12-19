/**
 * Every docs page's toolbar sits in the header after the search box, ends
 * with Info (page stats) then Appearance (zoom / theme), and portals into
 * the layout search slot (lib/fumadocs/page-stats.ts).
 */
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vite-plus/test"
import { pageStats } from "../../../../packages/platform/debate-help-docs/lib/fumadocs/page-stats"
import { pageInfoRows } from "../../../../packages/platform/debate-help-docs/components/guides/page-info"

const helpDocs = (path: string) =>
  readFileSync(resolve(__dirname, "../../../../packages/platform/debate-help-docs", path), "utf8")

const SAMPLE = `---
title: Sample
---

import { Accordion } from 'fumadocs-ui/components/accordion';

## First section

Debaters ==read the marked words== of a card, as Shanahan (1993) argues.

![A figure](https://example.com/a.png)

See [the guide](/docs/learn) and the evidence (Alinsky 1971, 66; Hitchens 1999).

\`\`\`ts
const notCounted = "these words are code"
\`\`\`

| a | b |
| --- | --- |
| 1 | 2 |

## Second section

### A subsection

Last paragraph.
`

describe("pageStats", () => {
  const toc = [{ depth: 2 }, { depth: 2 }, { depth: 3 }]
  const stats = pageStats(SAMPLE, toc)

  it("counts the prose words, not code, frontmatter, imports or URLs", () => {
    expect(stats.words).toBe(35)
    expect(stats.readingMinutes).toBe(1)
  })

  it("counts sections, headings, links, figures, tables and code", () => {
    expect(stats.sections).toBe(2)
    expect(stats.headings).toBe(3)
    expect(stats.links).toBe(1)
    expect(stats.images).toBe(1)
    expect(stats.tables).toBe(1)
    expect(stats.codeBlocks).toBe(1)
    expect(stats.paragraphs).toBe(3)
  })

  it("counts author-date citations and highlighted words", () => {
    expect(stats.citations).toBe(3)
    expect(stats.highlightedWords).toBe(4)
    expect(stats.highlightedWords).toBeLessThanOrEqual(stats.words)
  })

  it("is all zeros for an empty page", () => {
    expect(pageStats("")).toMatchObject({ words: 0, readingMinutes: 0, paragraphs: 0, links: 0 })
  })
})

describe("pageInfoRows", () => {
  const stats = pageStats(SAMPLE, [{ depth: 2 }])
  const byLabel = (rows: ReturnType<typeof pageInfoRows>) =>
    Object.fromEntries(rows.map((row) => [row.label, row]))

  it("always shows words and reading time, skips zero counts, and shows highlighted words only when asked", () => {
    const rows = byLabel(pageInfoRows({ stats }))
    expect(rows.Words?.value).toBe("0.0k")
    expect(rows.Words?.amount).toBe(35)
    expect(rows.Characters?.value).toMatch(/^\d+\.\dk$/)
    expect(rows["Reading time"]?.value).toBe("1 min")
    expect(rows.Headings?.value).toBe("1")
    expect(rows["Words highlighted"]).toBeUndefined()
    expect(rows["Highlighted read time"]).toBeUndefined()
    expect(rows).not.toHaveProperty("Highlights")
    const withHighlights = byLabel(pageInfoRows({ stats, showHighlights: true }))
    expect(withHighlights["Words highlighted"]?.value).toBe("4")
    expect(withHighlights["Highlighted read time"]?.value).toBe("1 min")
    expect(byLabel(pageInfoRows({ stats: pageStats("One word") }))).not.toHaveProperty("Links")
  })

  it("adds the last-updated date when known, without a comparison bar", () => {
    const rows = byLabel(pageInfoRows({ stats, lastUpdated: "2026-11-23T12:00:00.000Z" }))
    expect(rows["Last updated"]?.value).toBe("Nov 23, 2026")
    expect(rows["Last updated"]?.amount).toBeUndefined()
  })
})

describe("docs page toolbar", () => {
  const page = helpDocs("routes/docs-page.tsx")
  const layout = helpDocs("routes/docs-layout.tsx")

  it("portals the toolbar into the header slot after the search box", () => {
    expect(layout).toContain("full: SearchWithToolbarSlot")
    expect(page).toContain("<HeaderToolbar>")
  })

  it("ends with Info then Appearance in the page toolbar", () => {
    const info = page.indexOf('<ToolbarItem label="Info">')
    const appearance = page.indexOf("<ThemesToolbarButton", info)
    const close = page.indexOf("</HeaderToolbar>")
    expect(info).toBeGreaterThan(-1)
    expect(page.indexOf("<PageInfoButton", info)).toBeGreaterThan(info)
    expect(appearance).toBeGreaterThan(info)
    expect(close).toBeGreaterThan(appearance)
    expect(page.slice(info, close)).not.toContain('<ToolbarItem label="Export"')
    // Appearance lives in the page tools group, not as a layout-slot sibling.
    const slot = helpDocs("components/fumadocs/layout/header-toolbar.tsx")
    const slotFn = slot.indexOf("export function SearchWithToolbarSlot")
    const nextExport = slot.indexOf("\nexport function", slotFn + 1)
    expect(slot.slice(slotFn, nextExport)).not.toContain("<ThemesToolbarButton")
  })
})
