/** @vitest-environment jsdom */
/**
 * JournalPaperCard must keep DOI links and the copy button outside any wrapping
 * card `<a>`. Nesting them inside fumadocs `<Card href>` made the browser rewrite
 * the SSR DOM and throw React #418 on `/journal`.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it } from "vite-plus/test"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

import { JournalPaperCard } from "../components/guides/journal-paper-card"
import { CopyCitationButton } from "../components/guides/copy-citation-button"

let root: Root | null = null
let container: HTMLElement | null = null

afterEach(async () => {
  await act(async () => root?.unmount())
  container?.remove()
  root = null
  container = null
})

describe("JournalPaperCard", () => {
  it("uses an article shell with a title link, so a DOI <a> and copy button stay nested legally", async () => {
    container = document.createElement("div")
    document.body.append(container)
    root = createRoot(container)

    await act(async () => {
      root!.render(
        <JournalPaperCard
          title="A Paper"
          description="Short blurb."
          href="/journal/a-paper"
        >
          <p>Summary of the paper.</p>
          <div className="journal-citation">
            <p className="journal-citation-text">
              Debate AI Institute. “A Paper.”{" "}
              <a href="https://doi.org/10.5281/zenodo.1">https://doi.org/10.5281/zenodo.1</a>.
            </p>
            <CopyCitationButton text="Debate AI Institute. “A Paper.”" />
          </div>
        </JournalPaperCard>,
      )
    })

    const card = container.querySelector("[data-journal-paper-card]")
    expect(card?.tagName).toBe("ARTICLE")
    expect(card?.querySelector(":scope > a")).toBeNull()

    const titleLink = card?.querySelector("h3 a")
    expect(titleLink?.getAttribute("href")).toBe("/journal/a-paper")
    expect(titleLink?.textContent).toBe("A Paper")

    const doi = card?.querySelector('a[href="https://doi.org/10.5281/zenodo.1"]')
    expect(doi).not.toBeNull()
    expect(doi?.closest("a[href='/journal/a-paper']")).toBeNull()

    const copy = card?.querySelector("button.journal-copy")
    expect(copy).not.toBeNull()
    expect(copy?.closest("a")).toBeNull()
  })
})
