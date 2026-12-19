/**
 * @fileoverview FormatRules keeps optional section ids for in-page anchors
 * (World Schools, Parliamentary) used by the Formats & Rules MDX page.
 */
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vite-plus/test"

import { FormatRules, NsdaRulebookCard, RuleCard } from "../components/guides/debate-rules"

describe("FormatRules", () => {
  it("renders an optional id on the section for in-page anchors", () => {
    const html = renderToStaticMarkup(
      <FormatRules id="world-schools" title="World Schools" badge="Teams" summary="Motion-based.">
        <RuleCard title="POIs">Brief questions.</RuleCard>
      </FormatRules>,
    )
    expect(html).toContain('id="world-schools"')
    expect(html).toContain("World Schools")
    expect(html).toContain("Teams")
  })
})

describe("NsdaRulebookCard", () => {
  it("links the Google Doc and the seasonal PDF", () => {
    const html = renderToStaticMarkup(<NsdaRulebookCard />)
    expect(html).toContain("NSDA High School Unified Manual")
    expect(html).toContain("Google Doc")
    expect(html).toContain("2026–27 PDF")
    expect(html).toContain("docs.google.com")
    expect(html).toContain("tabroom-files")
  })
})
