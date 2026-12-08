/** @vitest-environment jsdom */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock("../components/guides/voice-read-button", () => ({ VoiceReadButton: () => null }))
vi.mock("../components/guides/export-menu", () => ({ PageExportActions: () => null }))
vi.mock("../components/guides/card-voice", () => ({
  readCardsAloud: async () => {},
  readCardAloud: async () => {},
  stopCardVoice: () => {},
}))

import { ReferencesPanelButton } from "../components/guides/references-panel"
import {
  collectPanelItems,
  collectReferencesPageItems,
  compareReferenceItems,
  sortReferenceItems,
} from "../components/guides/references-panel-items"
import { TooltipProvider } from "../components/ui/tooltip"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { createProcessor } from "@mdx-js/mdx"
import remarkGfm from "remark-gfm"
import { splitFrontmatter } from "../lib/mdx/citation-backlinks"
import { rehypeCitationCards } from "../lib/mdx/rehype-citation-cards"
import { isSynergySlayerPage } from "../lib/mdx/remark-debate-highlight"

interface Entry {
  id: string
  number: number
  surname: string
  authors: string
  year: string
  citation: string
  quote: string
}

/** Written out of order on purpose: the page lists them as the author filed them. */
const ENTRIES: Entry[] = [
  { id: "ref-zeta-2001", number: 1, surname: "Zeta", authors: "Zeta", year: "2001", citation: "Zeta, Zed. <em>Last Book</em>. 2001.", quote: "Zeta quoted text." },
  { id: "ref-alvarez-2015", number: 2, surname: "Álvarez", authors: "Álvarez", year: "2015", citation: "Álvarez, Ana. “Accent.” 2015.", quote: "Alvarez quoted text." },
  { id: "ref-mosley-jensen-2009", number: 3, surname: "Mosley-Jensen", authors: "Mosley-Jensen", year: "2009", citation: "Mosley-Jensen, Brooks. “Theory.” 2009.", quote: "Mosley quoted text." },
  { id: "ref-batterman-2021", number: 4, surname: "Batterman", authors: "Batterman", year: "2021", citation: "Batterman, Bill. “Digging.” 2021.", quote: "Batterman quoted text." },
  { id: "ref-batterman-2005", number: 5, surname: "Batterman", authors: "Batterman", year: "2005", citation: "Batterman, Bill. “Earlier.” 2005.", quote: "Earlier quoted text." },
]

const ALPHABETICAL = ["ref-alvarez-2015", "ref-batterman-2005", "ref-batterman-2021", "ref-mosley-jensen-2009", "ref-zeta-2001"]

function referencesPage(): HTMLElement {
  const page = document.createElement("div")
  page.className = "synergy-slayer-doc"
  page.innerHTML =
    "<ol>" +
    ENTRIES.map(
      (e) =>
        `<li id="${e.id}" data-reference-number="${e.number}" data-reference-surname="${e.surname}" data-reference-authors="${e.authors}" data-reference-year="${e.year}" data-reference-spoken="${e.surname}">` +
        `<details><summary><span data-reference-backlinks=""><a href="/p#cite-1">jump</a></span>${e.citation}` +
        `<span class="reference-quote-status" data-reference-quote-status="full">icon</span></summary>` +
        `<div class="debate-card"><p>Summary of ${e.surname}.</p><p><em>${e.surname} is a professor.</em></p><p class="stats">📊 12 words</p><hr /><p><u>${e.quote}</u></p></div></details></li>`,
    ).join("") +
    "</ol>"
  return page
}

let root: Root | null = null
let host: HTMLElement | null = null

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.hasPointerCapture ??= () => false
  Element.prototype.releasePointerCapture ??= () => {}
  Element.prototype.scrollIntoView = vi.fn()
})

afterEach(async () => {
  await act(async () => root?.unmount())
  host?.remove()
  root = host = null
  document.body.innerHTML = ""
  localStorage.clear()
})

async function openPanel(page: HTMLElement) {
  document.body.append(page)
  host = document.createElement("div")
  document.body.append(host)
  root = createRoot(host)
  await act(async () =>
    root!.render(
      <TooltipProvider>
        <ReferencesPanelButton />
      </TooltipProvider>,
    ),
  )
  await act(async () => host!.querySelector<HTMLButtonElement>("button[aria-haspopup=dialog]")!.click())
  return document.querySelector<HTMLElement>("[data-references-panel]")!
}

describe("References page entries as panel items", () => {
  it("reads each list item's citation without the page's controls, and its whole card", () => {
    const [zeta] = collectReferencesPageItems(referencesPage())
    expect(zeta!.citation).toBe("Zeta, Zed. <em>Last Book</em>. 2001.")
    expect(zeta!.card).toContain("Summary of Zeta.")
    expect(zeta!.card).toContain("Zeta quoted text.")
    expect(zeta!.card).not.toContain("12 words")
    expect(zeta!.authors).toBe("Zeta")
    expect(zeta!.year).toBe("2001")
    expect(zeta!.number).toBe("1")
  })

  it("sorts alphabetically by the first author's surname, accents ignored, then year", () => {
    const items = collectPanelItems(referencesPage())
    expect(items.map((item) => item.entry!.element.id)).toEqual(ALPHABETICAL)
    expect(items.map((item) => item.href.split("#")[1])).toEqual(ALPHABETICAL)
  })

  it("breaks a surname tie by the other authors, then the year, then the list number", () => {
    const base = collectReferencesPageItems(referencesPage())[0]!
    const make = (surname: string, authors: string, year: string, number: string) => ({
      ...base,
      authors,
      year,
      number,
      entry: { ...base.entry!, surname },
    })
    const a = make("Smith", "Smith & Adams", "2000", "9")
    const b = make("Smith", "Smith & Brown", "1990", "1")
    expect(sortReferenceItems([b, a]).map((item) => item.authors)).toEqual(["Smith & Adams", "Smith & Brown"])
    expect(compareReferenceItems(make("Smith", "Smith", "1999", "5"), make("Smith", "Smith", "2001", "2"))).toBeLessThan(0)
    expect(compareReferenceItems(make("Smith", "Smith", "2001", "2"), make("Smith", "Smith", "2001", "5"))).toBeLessThan(0)
  })

  it("lists nothing for a page that is not a References page", () => {
    const page = document.createElement("div")
    page.innerHTML = "<p>No list.</p>"
    expect(collectReferencesPageItems(page)).toEqual([])
    expect(collectPanelItems(page)).toEqual([])
  })
})

describe("the References button on a References page", () => {
  it("shows every entry alphabetically, each with its full text", async () => {
    const panel = await openPanel(referencesPage())
    expect(panel.getAttribute("aria-label")).toBe("All references, in alphabetical order")
    expect(panel.textContent).toContain("References · 5")
    const entries = [...panel.querySelectorAll<HTMLElement>("li[data-reference-index]")]
    expect(entries).toHaveLength(5)
    const surnames = ["Álvarez", "Batterman", "Batterman", "Mosley-Jensen", "Zeta"]
    entries.forEach((entry, i) => expect(entry.querySelector("[data-reference-citation]")!.textContent).toContain(`${surnames[i]}, `))
    const quotes = ["Alvarez", "Earlier", "Batterman", "Mosley", "Zeta"]
    entries.forEach((entry, i) => expect(entry.textContent).toContain(`${quotes[i]} quoted text.`))
    expect(panel.textContent).not.toContain("12 words")
  })

  it("scrolls to the entry's #ref anchor and opens its card, leaving the page's anchors alone", async () => {
    const page = referencesPage()
    const panel = await openPanel(page)
    const mosley = panel.querySelectorAll<HTMLElement>("li[data-reference-index]")[3]!
    const jump = mosley.querySelector<HTMLButtonElement>('button[title="Show this entry on the page"]')!
    await act(async () => jump.click())
    const li = page.querySelector<HTMLElement>("#ref-mosley-jensen-2009")!
    expect(li.classList.contains("citation-link-flash")).toBe(true)
    expect(li.querySelector("details")!.hasAttribute("open")).toBe(true)
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
    expect([...page.querySelectorAll("li")].map((el) => el.id)).toEqual(ENTRIES.map((e) => e.id))
  })

  it("still lists a page's citations in the order cited when it has no References list", async () => {
    const page = document.createElement("div")
    page.className = "synergy-slayer-doc"
    page.innerHTML = "<p>No citations here.</p>"
    const panel = await openPanel(page)
    expect(panel.getAttribute("aria-label")).toBe("References cited on this page")
    expect(panel.textContent).toContain("No citations with reference cards on this page.")
  })
})

describe("the five Volume 1 papers", () => {
  const journal = path.join(import.meta.dirname, "../content/docs/journal")
  const papers = [
    "synergy-slayer-critiques",
    "synergy-slayer-critical-theory",
    "synergy-slayer-intrinsicness",
    "synergy-slayer-activism",
    "synergy-slayer-collective-consciousness",
  ]

  it.each(papers)("%s: its References page is a Synergy Slayer page whose entries carry the panel's data", { timeout: 30_000 }, (paper) => {
    const file = path.join(journal, paper, "references.mdx")
    expect(existsSync(file)).toBe(true)
    expect(isSynergySlayerPage(`journal/${paper}/references.mdx`)).toBe(true)
    const code = String(
      createProcessor({ format: "mdx", remarkPlugins: [remarkGfm], rehypePlugins: [rehypeCitationCards] }).processSync({
        path: file,
        value: splitFrontmatter(readFileSync(file, "utf8")).body,
      }),
    )
    expect(code).toContain('"data-reference-surname"')
    expect(code).toContain('"data-reference-number"')
  })
})
