import { describe, expect, it } from "vite-plus/test"
import {
  extractSpeechDocHeadings,
  formatHeadingsForDisplay,
  parseHeadingsFromDisplay,
} from "../src/utils/speech-doc-headings"

const DOC = ["# Pocket", "text", "## Hat", "### Block", "#### Tag", "#NoSpace", "  ## Indented", "## Trailing  "].join("\n")

describe("extractSpeechDocHeadings", () => {
  it("keeps headings up to depth 3 by default, with trimmed text and the trimmed raw line", () => {
    expect(extractSpeechDocHeadings(DOC)).toEqual([
      { level: 1, text: "Pocket", raw: "# Pocket" },
      { level: 2, text: "Hat", raw: "## Hat" },
      { level: 3, text: "Block", raw: "### Block" },
      { level: 2, text: "Trailing", raw: "## Trailing" },
    ])
  })

  it("honours a custom depth", () => {
    expect(extractSpeechDocHeadings(DOC, { depth: 1 }).map((h) => h.text)).toEqual(["Pocket"])
    expect(extractSpeechDocHeadings(DOC, { depth: 4 }).map((h) => h.text)).toContain("Tag")
  })

  it("needs a space after the hashes and only matches at the start of a line", () => {
    expect(extractSpeechDocHeadings("#NoSpace\n  ## Indented\ntext # not heading")).toEqual([])
  })

  it("is empty for a document with no headings", () => {
    expect(extractSpeechDocHeadings("")).toEqual([])
  })
})

describe("formatHeadingsForDisplay / parseHeadingsFromDisplay", () => {
  it("round-trips levels and text", () => {
    const headings = extractSpeechDocHeadings(DOC)
    const display = formatHeadingsForDisplay(headings)
    expect(display).toBe("# Pocket\n## Hat\n### Block\n## Trailing")
    expect(parseHeadingsFromDisplay(display)).toEqual(headings)
  })

  it("parses any depth, including past the extraction default", () => {
    expect(parseHeadingsFromDisplay("##### Deep")).toEqual([{ level: 5, text: "Deep", raw: "##### Deep" }])
  })

  it("skips lines that are not headings", () => {
    expect(parseHeadingsFromDisplay("plain\n## Real\n#nope")).toEqual([{ level: 2, text: "Real", raw: "## Real" }])
    expect(formatHeadingsForDisplay([])).toBe("")
  })
})
