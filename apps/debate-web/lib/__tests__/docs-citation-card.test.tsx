// @vitest-environment jsdom
/**
 * Citation hover cards in the Synergy Slayer pages
 * (`packages/platform/debate-help-docs/components/guides/citation-card.tsx`): the link
 * carries its entry as data attributes, which the References panel reads.
 */
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vite-plus/test"
import { CitationCard } from "../../../../packages/platform/debate-help-docs/components/guides/citation-card"

const PROPS = {
  href: "/journal/x/references#ref-smith-2019",
  number: "7",
  citation: "Smith, Jane. 2019. <em>Book</em>.",
  card: '<div class="debate-card"><p><em>Qual</em></p><hr /><p><u>Read me</u></p></div>',
  spoken: "Smith 19",
}

describe("citation cards", () => {
  it("keeps the entry on the link in the page HTML", () => {
    const html = renderToStaticMarkup(<CitationCard {...PROPS}>Smith (2019)</CitationCard>)
    expect(html).toContain('data-citation-spoken="Smith 19"')
    expect(html).toContain('data-citation-number="7"')
    expect(html).toContain("data-citation-card=")
  })
})
