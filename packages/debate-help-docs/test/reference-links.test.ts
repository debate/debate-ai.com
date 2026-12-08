import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { parseReferences } from "../lib/mdx/citation-cards"

const URL = "https://www.comm.uga.edu/news/stories/2009/theory-intrinsicness"

describe("Mosley-Jensen, “Theory of Intrinsicness”", () => {
  it.each(["synergy-slayer-intrinsicness", "synergy-slayer-activism"])("%s links to the UGA page", (paper) => {
    const source = readFileSync(path.join(import.meta.dirname, "../content/docs/journal", paper, "references.mdx"), "utf8")
    const entry = parseReferences(source).find((e) => e.id === "ref-mosley-jensen-2009")
    expect(entry).toBeDefined()
    expect(entry!.citationHtml).toContain(`<a href="${URL}">www.comm.uga.edu/news/stories/2009/theory-intrinsicness</a>.`)
    expect(entry!.citationHtml).toMatch(/^Mosley-Jensen, Brooks\. “Theory of Intrinsicness\.” Georgia Debate Union, 2009\. <a /)
  })
})
