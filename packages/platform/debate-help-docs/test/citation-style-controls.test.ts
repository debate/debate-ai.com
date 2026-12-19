/** @vitest-environment jsdom */
import { describe, expect, it } from "vite-plus/test"
import { applyStyle } from "../components/guides/citation-style-switcher"

const CITATION = "Batterman, Bill. “Digging into the Debate Theory Archives.” <em>The 3NR</em>, June 23, 2021."

function page(): { root: HTMLElement; summary: HTMLElement } {
  const root = document.createElement("div")
  root.innerHTML =
    `<ol><li id="ref-batterman-2021"><details><summary>` +
    `<span data-reference-backlinks=""><a href="/p#cite-1">jump</a></span>` +
    `${CITATION}` +
    `<span class="reference-quote-status" data-reference-quote-status="full">icon</span>` +
    `</summary><div class="debate-card"><p>Card.</p></div></details></li></ol>`
  return { root, summary: root.querySelector("summary")! }
}

describe("applyStyle with the entry's controls", () => {
  it("rewrites only the citation, keeping the back-link button first and the status icon last", () => {
    const { root, summary } = page()
    applyStyle(root, "apa")
    expect(summary.firstElementChild?.matches("[data-reference-backlinks]")).toBe(true)
    expect(summary.lastElementChild?.matches(".reference-quote-status")).toBe(true)
    expect(summary.querySelectorAll("[data-reference-backlinks]")).toHaveLength(1)
    expect(summary.textContent).toContain("Batterman, B. (2021")
    expect(summary.textContent).not.toContain("Batterman, Bill.")
    expect(summary.querySelector("[data-reference-backlinks]")!.nextSibling?.textContent).toContain("Batterman, B.")
  })

  it("switches back to Chicago from what the page was authored with", () => {
    const { root, summary } = page()
    applyStyle(root, "mla")
    applyStyle(root, "chicago")
    expect(summary.innerHTML).toContain(CITATION)
    expect(summary.firstElementChild?.matches("[data-reference-backlinks]")).toBe(true)
    expect(summary.lastElementChild?.matches(".reference-quote-status")).toBe(true)
  })
})
