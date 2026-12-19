import React, { createElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it } from "vite-plus/test"

import { CardContentViewer } from "../src/components/card-viewer/CardContentViewer"
import {
  clearSharedCitesPageTools,
  registerSharedCitesPageTools,
  type SharedCitesActionsContext,
  type SharedCitesPageToolsModule,
} from "../src/components/card-viewer/shared-cites-page-tools"

/** A result shaped like the search API's mapping of a stored card. */
function result(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    category: "DA",
    researchField: "Economics",
    argBlock: "Affirmative",
    summary: "This is the full text of the card and it should not appear in the header.",
    cite_short: "Smith 2024",
    cite: "Smith, John. 2024. Example Title. Example Press.",
    readCount: 7,
    highlightLength: 120,
    textLength: 400,
    word_count: 80,
    html: "<p><strong>Full card text</strong> appears once in the main body.</p>",
    tag: "Free speech",
    year: "24",
    page: "12",
    ...overrides,
  }
}

/** Counts non-overlapping occurrences of `needle` in `haystack`. */
function occurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1
}

function render(selectedResult: ReturnType<typeof result>) {
  return renderToStaticMarkup(
    <CardContentViewer selectedResult={selectedResult} viewMode="read" setViewMode={() => {}} wordCount={80} />,
  )
}

const stubViewerTools: SharedCitesPageToolsModule = {
  Root: ({ children }: { context: SharedCitesActionsContext; children: ReactNode }) =>
    createElement("div", null, children),
  Surface: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  Toolbar: () => createElement("div"),
  Viewer: ({ markdown, contentMode }: { markdown: string; contentMode?: string }) =>
    createElement(
      "div",
      { "data-testid": "shared-cites-mdx-body", "data-content-mode": contentMode ?? "show-all" },
      markdown,
    ),
}

afterEach(() => {
  clearSharedCitesPageTools()
})

describe("CardContentViewer", () => {
  it("shows the tag and citation without repeating the full summary at the top", () => {
    const markup = render(result())

    expect(markup).toContain("Free speech")
    expect(markup).toContain("Smith")
    expect(markup).not.toContain("This is the full text of the card and it should not appear in the header.")
    expect(markup).toContain("Full card text")
    expect(markup).toContain("card-star-rating")
  })

  it("offers a Copy menu beside Embiggen when a card is selected (mobile card layout)", () => {
    const markup = render(result())

    expect(markup).toContain('data-testid="card-copy-menu"')
    expect(markup).toContain('aria-label="Copy card text"')
    expect(markup).toContain("Embiggen")
  })

  it("renders a fumadocs-style page without header actions when layout is page", () => {
    const markup = renderToStaticMarkup(
      <CardContentViewer
        layout="page"
        selectedResult={result()}
        viewMode="read"
        setViewMode={() => {}}
        wordCount={80}
        articleUrl={null}
        onArticleUrlChange={() => {}}
      />,
    )

    expect(markup).toContain('data-testid="card-page"')
    expect(markup).toContain("<article")
    expect(markup).toContain("<h1")
    expect(markup).toContain("Free speech")
    expect(markup).not.toContain('data-testid="card-copy-menu"')
    expect(markup).not.toContain("Embiggen")
    expect(markup).not.toContain("card-star-rating")
  })

  it("uses the registered fumadocs MDX viewer for the page body when bound", () => {
    registerSharedCitesPageTools(stubViewerTools)
    const markup = renderToStaticMarkup(
      <CardContentViewer
        layout="page"
        selectedResult={result({ html: "<p><mark>key claim</mark> here</p>" })}
        viewMode="read"
        setViewMode={() => {}}
        wordCount={80}
        articleUrl={null}
        onArticleUrlChange={() => {}}
      />,
    )

    expect(markup).toContain('data-testid="shared-cites-mdx-body"')
    expect(markup).toContain("==key claim==")
    expect(markup).toContain('data-content-mode="show-all"')
  })

  it("omits the in-article title when DocsPageHeader owns it", () => {
    registerSharedCitesPageTools(stubViewerTools)
    const markup = renderToStaticMarkup(
      <CardContentViewer
        layout="page"
        showTitle={false}
        selectedResult={result()}
        viewMode="read"
        setViewMode={() => {}}
        wordCount={80}
        articleUrl={null}
        onArticleUrlChange={() => {}}
      />,
    )

    expect(markup).toContain('data-testid="card-page"')
    expect(markup).not.toContain("<h1")
    expect(markup).toContain('data-testid="structured-cite"')
    expect(markup).toContain('data-testid="shared-cites-mdx-body"')
  })

  it("shows the tag once when the card body opens with its own tag heading", () => {
    const tag = "Nuclear deterrence solves existential threats"
    const markup = render(
      result({
        tag,
        html: `<h4>${tag}</h4><p>Chilton 18—USAF, Retired. Deterrence underpins security.</p>`,
      }),
    )

    expect(occurrences(markup, tag)).toBe(1)
    expect(markup).toContain("Deterrence underpins security.")
  })

  it("shows the citation once when cite and cite_short are the same string", () => {
    const markup = render(
      result({
        cite: "Chilton 18",
        cite_short: "Chilton 18",
        year: "18",
        html: "<p>Deterrence underpins security.</p>",
      }),
    )

    expect(occurrences(markup, "Chilton")).toBe(1)
  })

  it("keeps the body's citation line when it qualifies the author further", () => {
    const markup = render(
      result({
        cite: "Chilton 18",
        cite_short: "Chilton 18",
        year: "18",
        html: "<p>Chilton 18—USAF, Retired Former commander, US Strategic Command</p><p>Body.</p>",
      }),
    )

    expect(markup).toContain("US Strategic Command")
    expect(markup).toContain("Body.")
  })

  it("renders the season year rather than the four-digit year in the badge", () => {
    const markup = render(result({ year: "2018", cite_short: "Chilton 18" }))

    expect(markup).toContain(">18<")
  })

  it("shows the citation year when the indexed year is a later caselist season", () => {
    const markup = render(
      result({
        year: "2026",
        cite_short: "Hobbs 21",
        cite: "Hobbs 21 [Alice Hobbs, analyst, 2021, Foreign Affairs]",
      }),
    )

    expect(markup).toContain(">21<")
    expect(markup).not.toContain(">26<")
  })

  it("omits the year badge entirely for a card with no parseable year", () => {
    const markup = render(result({ year: "", cite_short: "Birhane and van Dijk", cite: "" }))

    expect(markup).toContain("Birhane and van Dijk")
    expect(markup).not.toContain("bg-yellow")
  })

  it("parses curly-brace dumps into Authors yy — quals + citation, without the raw dump", () => {
    const dump =
      'Munevar 14 {Gonzalo Munevar, philosopher of science, 2014, Space Press} - ("Space exploration") rory'
    const markup = render(
      result({
        cite: dump,
        cite_short: dump.slice(0, 80),
        year: "2014",
        html: "<p>Body of the card.</p>",
      }),
    )

    expect(markup).toContain('data-testid="structured-cite"')
    expect(markup).toContain("Munevar")
    expect(markup).toContain(">14<")
    expect(markup).toContain("philosopher of science")
    expect(markup).toContain("Gonzalo Munevar")
    expect(markup).not.toContain("{Gonzalo")
    expect(markup).not.toContain("rory")
    // Word count stays off the cite chrome (title-only), not a visible "{N} words" row.
    expect(markup).not.toMatch(/>\s*\d+\s+words\s*</)
  })

  it("links a DOI from a parsed Verbatim cite", () => {
    const markup = render(
      result({
        cite_short: "Farquhar 17",
        cite: "Farquhar 17 [Sebastian Farquhar, Research scientist at DeepMind, 2017, Global Priorities Project, https://doi.org/10.1287/isre.2021.0615]",
        year: "2017",
        html: "<p>Body.</p>",
      }),
    )

    expect(markup).toContain('href="https://doi.org/10.1287/isre.2021.0615"')
    expect(markup).toContain("doi.org/10.1287/isre.2021.0615")
    expect(markup).toContain("Research scientist at DeepMind")
  })

  it("offers to open the source page and pull its full article when the cite has a URL", () => {
    const url = "https://www.foreignaffairs.com/articles/deterrence-2024"
    const markup = render(result({ cite: `Smith, John. 2024. Example Title. Foreign Affairs. ${url}, accessed 7-12-24` }))

    expect(markup).toContain(`href="${url}"`)
    expect(markup).toContain('target="_blank"')
    expect(markup).toContain('rel="noopener noreferrer"')
    expect(markup).toContain("Open page")
    expect(markup).toContain("Full article")
    // The article panel stays closed until asked for.
    expect(markup).not.toContain('aria-label="Source article"')
  })

  it("shows neither source button for a card with no URL", () => {
    const markup = render(result())

    expect(markup).not.toContain("Open page")
    expect(markup).not.toContain("Full article")
  })

  describe("Embiggen toggle", () => {
    const marked = '<p>Intro <u>underlined only</u> text.</p><p><mark>highlighted words here</mark></p>'
    const renderMode = (viewMode: "read" | "highlight", html: string) =>
      renderToStaticMarkup(
        <CardContentViewer selectedResult={result({ html })} viewMode={viewMode} setViewMode={() => {}} wordCount={80} />,
      )

    it("shows only the highlighting when embiggen is on and the card has highlighting", () => {
      const markup = renderMode("highlight", marked)

      expect(markup).toContain("editor highlighted")
      expect(markup).toContain("Embiggen on")
      expect(markup).toContain('aria-checked="true"')
      expect(markup).toContain("Embiggen on: only the highlighting is shown")
    })

    it("falls back to underlining when fewer than two words are highlighted", () => {
      const markup = renderMode("highlight", "<p>Some <u>underlined</u> text <mark>one</mark></p>")

      expect(markup).toContain("editor underlined")
      expect(markup).not.toContain("editor highlighted")
    })

    it("shows everything, with underlining and highlighting, when embiggen is off", () => {
      const markup = renderMode("read", marked)

      expect(markup).toContain("show-all")
      expect(markup).toContain("Embiggen off")
      expect(markup).toContain('aria-checked="false"')
      expect(markup).toContain("Embiggen off: the whole card is shown")
    })
  })
})
