import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { countParagraphs, pageStats, sentenceCount } from "../lib/fumadocs/page-stats"

const S1 = "Playing games is important for the development of children."
const S2 = "Adults need to play games just as much as children do."

describe("countParagraphs", () => {
  it("counts blank-line-separated prose blocks, not headings, tables, imports or rules", () => {
    const markdown = `import X from "x"\n\n# Title\n\nFirst paragraph here.\n\n| a | b |\n| - | - |\n\nSecond paragraph here.\n\n---\n`
    expect(countParagraphs(markdown)).toBe(2)
  })

  it("counts every item of a list that has no blank lines between its items", () => {
    const items = Array.from({ length: 12 }, (_, i) => `${i + 1}. Item number ${i + 1} of the list`).join("\n")
    expect(countParagraphs(items)).toBe(12)
    expect(countParagraphs("- one thing\n- another thing\n  - a nested thing\n* starred thing")).toBe(4)
  })

  it("counts each `<p>` with words in list items written as HTML cards, as the References page does", () => {
    const entry = (n: number) =>
      `${n}. <details><summary>Author, ${n}.</summary><div className="debate-card"><p>A description of source ${n}.</p><p className="stats">📊 <u>24</u> <mark>24</mark></p><hr /><p><u><mark>quoted words ${n}</mark></u></p></div></details>`
    const list = [1, 2, 3].map(entry).join("\n")
    expect(countParagraphs(`<ExpandAllDetails />\n\n${list}`)).toBe(6)
  })

  it("counts list items led by a tag when they have words, but not a bare component", () => {
    expect(countParagraphs("1. <a href=\"/x\">A linked entry</a>\n2. <Thing />")).toBe(1)
  })

  it("counts words inside raw HTML paragraphs, but not components or card grids", () => {
    expect(countParagraphs("<p>Real words here.</p>\n\n<Cards><Card title=\"x\" /></Cards>\n\n<div>layout only</div>")).toBe(1)
  })

  it("handles CRLF line endings and extra blank lines", () => {
    expect(countParagraphs("One paragraph.\r\n\r\n\r\n\r\nTwo paragraphs.\r\n\r\n- an item\r\n- another item")).toBe(4)
  })

  it("counts a very long single-paragraph doc as one, and an empty one as none", () => {
    expect(countParagraphs(Array.from({ length: 5000 }, () => "word").join(" "))).toBe(1)
    expect(countParagraphs("")).toBe(0)
  })

  it("reports more than one paragraph for a long References-style page", () => {
    const list = Array.from({ length: 200 }, (_, i) => `${i + 1}. <details><summary>Author ${i}.</summary><div><p>${"word ".repeat(300)}</p></div></details>`).join("\n")
    const stats = pageStats(`---\ntitle: References\n---\n\n${list}\n`)
    expect(stats.words).toBeGreaterThan(60000)
    expect(stats.paragraphs).toBe(200)
  })
})

describe("sentenceCount", () => {
  it("counts the sentences of running prose with the splitter, a line at a time", () => {
    expect(sentenceCount(`${S1} ${S2}\n\n${S1}`)).toBe(3)
  })

  it("leaves out headings, tables, code, front matter and summary lines", () => {
    const markdown = `---\ntitle: Sentences. And more sentences.\n---\n\n## A heading. With two sentences.\n\n| Cell one. | Cell two. |\n| - | - |\n\n\`\`\`ts\nconst a = 1. Not prose.\n\`\`\`\n\n<details><summary>A citation line. Second.</summary><p>${S1}</p></details>\n\n${S2}`
    expect(sentenceCount(markdown)).toBe(2)
  })

  it("ends a sentence at the end of each HTML paragraph or list item", () => {
    expect(sentenceCount("- Item one of the list here\n- Item two of the list here")).toBe(2)
    expect(sentenceCount("<p>First html paragraph without a stop</p><p>Second html paragraph without a stop</p>")).toBe(2)
  })

  it("is zero for a page with no prose, and repeat calls give the same answer", () => {
    expect(sentenceCount("")).toBe(0)
    expect(sentenceCount("# Only a heading")).toBe(0)
    expect(sentenceCount(S1)).toBe(sentenceCount(S1))
  })

  it("forgets old pages rather than growing without bound", () => {
    for (let i = 0; i < 120; i++) expect(sentenceCount(`Page ${i} has a single sentence of text.`)).toBe(1)
  })

  it("is part of pageStats", () => {
    expect(pageStats(`${S1} ${S2}`).sentences).toBe(2)
  })
})

describe("the References page of the Synergy Slayer critiques (tens of thousands of words)", () => {
  const stats = pageStats(
    readFileSync(new URL("../content/docs/journal/synergy-slayer-critiques/references.mdx", import.meta.url), "utf8"),
  )

  it("has a paragraph for each entry's text, not just one", () => {
    expect(stats.words).toBeGreaterThan(50000)
    expect(stats.paragraphs).toBeGreaterThan(300)
  })

  it("has a sentence count in the thousands", () => {
    expect(stats.sentences).toBeGreaterThan(1000)
  })
})
