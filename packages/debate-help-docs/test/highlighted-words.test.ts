import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { countHighlightedWords, pageStats } from "../lib/fumadocs/page-stats"

describe("highlighted words", () => {
  it("counts the words in each ==highlight==, not the highlights", () => {
    expect(countHighlightedWords("Plain ==two words== and ==one== more.")).toBe(3)
    expect(pageStats("Plain ==two words== and ==one== more.").highlightedWords).toBe(3)
  })

  it("counts a word once when highlight, underline and bold overlap", () => {
    expect(countHighlightedWords("An <u><mark>under <strong>lined</strong> claim</mark></u> here.")).toBe(3)
    expect(countHighlightedWords("An ==a **bold** claim== here.")).toBe(3)
    expect(countHighlightedWords("<mark>outer <mark>inner</mark> words</mark> out")).toBe(3)
    expect(countHighlightedWords("==x <mark>y z</mark> w== out")).toBe(4)
    expect(countHighlightedWords("<u>underlined</u> **bold** only")).toBe(0)
  })

  it("splits words as the Words count does, so highlights never exceed words", () => {
    const md = "Don't ==state-of-the-art re-cut== it's ==[a link](https://example.com/x y) and `code`== 2026 {skipped} <i>tag</i>."
    const stats = pageStats(md)
    expect(stats.highlightedWords).toBe(6)
    expect(stats.highlightedWords).toBeLessThanOrEqual(stats.words)
    const all = pageStats("==Every word here is highlighted==")
    expect(all.highlightedWords).toBe(all.words)
  })

  it("leaves out code, elided text and the stats line of a reference card", () => {
    const md = [
      "Intro ==one== word.",
      "```md",
      "==not counted== <mark>nor this</mark>",
      "```",
      '<p className="stats">📊 <u>131</u> <mark>57</mark></p>',
      '<p>Read <mark>these two</mark> <mark className="debate-elided" title="Omitted">recovered text</mark> end</p>',
    ].join("\n")
    expect(countHighlightedWords(md)).toBe(3)
  })

  it("is zero without highlights and for an empty page", () => {
    expect(countHighlightedWords("")).toBe(0)
    expect(pageStats("No marks at all here").highlightedWords).toBe(0)
    expect(countHighlightedWords("An unclosed ==marker stays plain")).toBe(0)
  })

  it("never exceeds the words of a real references page", () => {
    const stats = pageStats(
      readFileSync(new URL("../content/docs/journal/synergy-slayer-critiques/references.mdx", import.meta.url), "utf8"),
    )
    expect(stats.highlightedWords).toBeGreaterThan(1000)
    expect(stats.highlightedWords).toBeLessThan(stats.words)
  })
})
