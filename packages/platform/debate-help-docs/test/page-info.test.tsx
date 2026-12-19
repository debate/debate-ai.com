import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vite-plus/test"
import { formatKilo, PageInfoPanel, pageInfoRows } from "../components/guides/page-info"
import { pageStats } from "../lib/fumadocs/page-stats"

const SAMPLE =
  "Playing games has always been thought to be important to the development of well-balanced and creative children; however, what part, if any, they should play in the lives of adults has never been researched that deeply. I believe that playing games is every bit as important for adults as for children. Not only is taking time out to play games with our children and other adults valuable to building interpersonal relationships but is also a wonderful way to release built up tension."

const MARKDOWN = `## First

${SAMPLE} Debaters ==read the marked words== (Shanahan 1993).

## Second

![A figure](https://example.com/a.png)

A short closing paragraph.
`

const render = (markdown: string, extra: object = {}) =>
  renderToStaticMarkup(<PageInfoPanel stats={pageStats(markdown, [{ depth: 2 }, { depth: 2 }])} {...extra} />)

describe("PageInfoPanel", () => {
  const html = render(MARKDOWN, { lastUpdated: "2026-11-23T12:00:00.000Z", showHighlights: true })

  it("puts a decorative icon beside every stat", () => {
    const labels = [
      "Words",
      "Reading time",
      "Characters",
      "Difficulty",
      "Sections",
      "Headings",
      "Paragraphs",
      "Sentences",
      "Figures",
      "Citations",
      "Words highlighted",
      "Highlighted read time",
      "Last updated",
    ]
    const icons = new Set<string>()
    for (const label of labels) {
      const row = html.match(new RegExp(`<dt[^>]*>(?:(?!</dt>).)*${label}</dt>`))?.[0]
      expect(row, label).toBeDefined()
      const icon = row!.match(/<svg[^>]*class="[^"]*lucide-([a-z-]+)[^"]*"[^>]*aria-hidden="true"/)?.[1]
      expect(icon, label).toBeDefined()
      icons.add(icon!)
    }
    expect(icons.size).toBe(labels.length)
  })

  it("lays metrics out in two columns", () => {
    expect(html).toMatch(/<dl class="grid grid-cols-2 /)
  })

  it("shows highlighted read time from the highlighted word count", () => {
    expect(html).toMatch(/>Highlighted read time<\/dt><dd[^>]*>1 min/)
    expect(html.indexOf("Highlighted read time</dt>")).toBeGreaterThan(html.indexOf("Words highlighted</dt>"))
    expect(render(MARKDOWN, { showHighlights: false })).not.toContain("Highlighted read time")
    expect(render("No marks here", { showHighlights: true })).not.toContain("Highlighted read time")
  })

  it("shows the sentence count, from the sentence splitter, after the paragraph count", () => {
    const { sentences } = pageStats(MARKDOWN)
    expect(sentences).toBeGreaterThanOrEqual(5)
    expect(html).toMatch(new RegExp(`Sentences</dt><dd[^>]*>${sentences}`))
    expect(html.indexOf("Sentences</dt>")).toBeGreaterThan(html.indexOf("Paragraphs</dt>"))
  })

  it("leaves the sentence row out of an empty document", () => {
    expect(render("")).not.toContain("Sentences")
  })

  it("shows the Doc Metrics title", () => {
    expect(html).toMatch(/>Doc Metrics</)
    expect(html).not.toContain("Page stats")
  })

  it("shows difficulty (100 minus readability) as one compact row with only the percentage and its label", () => {
    const { score, band, difficulty } = pageStats(MARKDOWN).readability
    expect(difficulty).toBe(100 - score!)
    expect(html).toMatch(new RegExp(`>Difficulty</dt><dd[^>]*>${difficulty}% ${band}`))
    expect(html).not.toContain("Readability")
    expect(html).not.toContain('role="progressbar"')
    expect(html).not.toContain("<details")
    expect(html).not.toContain("/100")
    for (const label of ["Flesch", "Gunning Fog", "SMOG", "Coleman-Liau", "Linsear Write", "Text standard", "Grade levels"]) {
      expect(html).not.toContain(label)
    }
    expect(html).not.toContain("NaN")
  })

  it("shows an em dash for difficulty of an empty document", () => {
    const empty = render("")
    expect(empty).toMatch(/>Difficulty<\/dt><dd[^>]*>\u2014/)
    expect(empty).not.toContain("NaN")
    expect(empty).toMatch(/>Words<\/dt><dd[^>]*>0\.0k/)
  })

  it("shows Words and Characters as kilo units", () => {
    const stats = pageStats(MARKDOWN, [{ depth: 2 }, { depth: 2 }])
    expect(html).toMatch(new RegExp(`>Words</dt><dd[^>]*>${formatKilo(stats.words)}`))
    expect(html).toMatch(new RegExp(`>Characters</dt><dd[^>]*>${formatKilo(stats.characters)}`))
    expect(html).not.toMatch(/>Words<\/dt><dd[^>]*>\d{1,3}(?:,\d{3})+</)
  })

  it("draws a relative bar for each numeric metric, but not for Last updated", () => {
    const bars = html.match(/data-metric-bar=""/g) ?? []
    const numericRows = pageInfoRows({
      stats: pageStats(MARKDOWN, [{ depth: 2 }, { depth: 2 }]),
      lastUpdated: "2026-11-23T12:00:00.000Z",
      showHighlights: true,
    }).filter((row) => row.amount != null)
    expect(bars.length).toBe(numericRows.length)
    expect(html).toMatch(/data-tone="neutral"/)
    expect(html).not.toMatch(/bg-emerald-500|bg-orange-500/)
    expect(html).toContain("bg-fd-muted-foreground/35")
    const lastUpdated = html.match(/Last updated<\/dt><dd[^>]*>([\s\S]*?)<\/dd>/)?.[1] ?? ""
    expect(lastUpdated).not.toContain("data-metric-bar")
  })
})
