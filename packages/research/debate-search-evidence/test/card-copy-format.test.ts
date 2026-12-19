import { describe, expect, it } from "vite-plus/test"

import {
  CARD_COPY_FORMATS,
  cardCiteText,
  cardFullMarkdown,
  cardHighlightedText,
  cardHtmlToMarkdown,
  formatCardCopy,
  isCardCopyFormat,
} from "../src/lib/card-copy-format"

const sample = {
  tag: "Warming causes extinction",
  cite: "Smith 24 [Jane Smith, Climate scientist, 2024]",
  cite_short: "Smith 24",
  html: "<p>Intro text. <mark>Warming is catastrophic</mark> and <mark>extinction follows</mark>.</p><p>More <strong>context</strong>.</p>",
  summary: "fallback summary",
}

describe("card-copy-format", () => {
  it("lists the menu formats in a stable order", () => {
    expect(CARD_COPY_FORMATS.map((f) => f.value)).toEqual([
      "cite",
      "cite-tag",
      "highlighted",
      "markdown",
    ])
    expect(isCardCopyFormat("cite")).toBe(true)
    expect(isCardCopyFormat("plain")).toBe(false)
  })

  it("prefers the full cite over cite_short", () => {
    expect(cardCiteText(sample)).toBe(sample.cite)
    expect(cardCiteText({ cite_short: "Smith 24" })).toBe("Smith 24")
    expect(cardCiteText({})).toBe("")
  })

  it("extracts highlighted runs in reading order", () => {
    expect(cardHighlightedText(sample)).toBe("Warming is catastrophic extinction follows")
    expect(cardHighlightedText({ html: "<p>no marks</p>" })).toBe("")
  })

  it("formats cite and cite-with-tag", () => {
    expect(formatCardCopy("cite", sample)).toBe(sample.cite)
    expect(formatCardCopy("cite-tag", sample)).toBe(`${sample.tag}\n\n${sample.cite}`)
    expect(formatCardCopy("cite-tag", { cite: "Only cite" })).toBe("Only cite")
  })

  it("formats tag, cite, and highlighted text like the editor section copy", () => {
    expect(formatCardCopy("highlighted", sample)).toBe(
      `${sample.tag}\n${sample.cite}\nWarming is catastrophic extinction follows`,
    )
  })

  it("converts card HTML to markdown with highlights and bold", () => {
    expect(cardHtmlToMarkdown(sample.html)).toContain("==Warming is catastrophic==")
    expect(cardHtmlToMarkdown(sample.html)).toContain("==extinction follows==")
    expect(cardHtmlToMarkdown(sample.html)).toContain("**context**")
  })

  it("builds full-card markdown with a tag heading", () => {
    const md = cardFullMarkdown(sample)
    expect(md.startsWith(`# ${sample.tag}`)).toBe(true)
    expect(md).toContain(sample.cite)
    expect(md).toContain("==Warming is catastrophic==")
    expect(formatCardCopy("markdown", sample)).toBe(md)
  })

  it("falls back to summary when html is empty for markdown", () => {
    expect(formatCardCopy("markdown", { tag: "T", cite: "C", summary: "body only" })).toBe(
      "# T\n\nC\n\nbody only",
    )
  })
})
