/**
 * @fileoverview Pins the journal's single "About Journal" page: the former
 * "Call for Papers" page is titled About Journal and holds Peer review,
 * Licensing, Fees and Editorial board as sections (anchors #peer-review,
 * #licensing, #fees, #editorial-board) beside the call for papers. The four
 * former pages are gone from the content, sidebar order and sitemap, their old
 * addresses 308 to the section anchors, the masthead links to the anchors, and
 * every gap in the journal's policies is flagged on the page as "To be
 * confirmed".
 *
 * Lives here because debate-help-docs is not a Vitest project of its own.
 */
import { readFileSync, readdirSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { renderToStaticMarkup } from "react-dom/server"
import { createElement } from "react"
import { describe, expect, it } from "vitest"
import { matchRedirect, requestContextFromRequest } from "vinext/config/config-matchers"
import { NAV } from "../../../../packages/debate-help-docs/components/guides/journal-masthead"
import {
  BOARD_EMPTY_MESSAGE,
  EditorialBoard,
} from "../../../../packages/debate-help-docs/components/guides/editorial-board"
import { EDITORIAL_BOARD } from "../../../../packages/debate-help-docs/lib/journal/editorial-board"
import { docsSitemapEntries } from "@/lib/seo/sitemap"
import nextConfig from "../../next.config.mjs"

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..")
const JOURNAL_DIR = join(REPO_ROOT, "packages/debate-help-docs/content/journal")
const read = (name: string) => readFileSync(join(JOURNAL_DIR, name), "utf8")
const frontmatter = (mdx: string, key: string) => mdx.match(new RegExp(`^${key}: (.+)$`, "m"))?.[1]

const SECTIONS = [
  { slug: "peer-review", title: "Peer Review", heading: "Peer review" },
  { slug: "licensing", title: "Licensing", heading: "Licensing" },
  { slug: "fees", title: "Fees", heading: "Fees" },
  { slug: "editorial-board", title: "Editorial Board", heading: "Editorial board" },
] as const

/** The text of the `## heading` section, up to the next `## ` heading. */
function section(mdx: string, heading: string): string {
  const start = mdx.indexOf(`\n## ${heading}\n`)
  expect(start, heading).toBeGreaterThan(-1)
  const next = mdx.indexOf("\n## ", start + 1)
  return mdx.slice(start, next === -1 ? undefined : next)
}

type Redirect = Parameters<typeof matchRedirect>[1][number]
const redirects = (await nextConfig.redirects!()) as Redirect[]
function redirectFor(path: string) {
  const url = new URL(path, "https://d.ebate.app")
  const match = matchRedirect(url.pathname, redirects, requestContextFromRequest(new Request(url)))
  return match ? { status: match.statusCode, destination: match.destination } : null
}

describe("About Journal page", () => {
  const page = read("index.mdx")

  it("is titled About Journal, with a description", () => {
    expect(frontmatter(page, "title")).toBe("About Journal")
    expect(frontmatter(page, "description")).toMatch(/scope, article types, submission instructions/)
  })

  it("no longer carries the Call for Papers title", () => {
    expect(frontmatter(page, "title")).not.toMatch(/Call for Papers/i)
  })

  it("overviews scope, article types and submission instructions", () => {
    expect(page).toContain("## Scope and article types")
    expect(page).toMatch(/Full paper \| 5,000 to 40,000 words/)
    expect(page).toMatch(/Research note \| 2,000 to 5,000 words/)
    expect(page).toContain("## How to submit")
    expect(page).toContain("support@debate-ai.com")
  })

  it("holds Peer review, Licensing, Fees and Editorial board as sections", () => {
    for (const { heading } of SECTIONS) expect(page).toMatch(new RegExp(`^## ${heading}$`, "m"))
  })

  it("no longer links to separate policy pages or the Journal policies cards", () => {
    for (const { slug } of SECTIONS) expect(page).not.toContain(`/journal/${slug}`)
    expect(page).not.toContain("## Journal policies")
  })

  it("links to its own sections by anchor", () => {
    expect(page).toContain("](#peer-review)")
    expect(page).toContain("](#licensing)")
    expect(page).toContain("](#fees)")
    expect(page).toContain("](#editorial-board)")
  })

  it("keeps the call for papers under its own heading, with its deadline, topics and submission link", () => {
    const start = page.indexOf("\n## Call for Papers")
    expect(start).toBeGreaterThan(-1)
    const section = page.slice(start, page.indexOf("\n## Reading tools"))
    expect(section).toMatch(/Volume 2 \(2027\)/)
    expect(section).toMatch(/Rolling, no fixed date/)
    expect(section).toMatch(/Topics of interest/)
    expect(section).toContain("mailto:support@debate-ai.com")
  })
})

describe("About Journal sections", () => {
  const page = read("index.mdx")

  it("has no separate pages for the four sections", () => {
    const files = new Set(readdirSync(JOURNAL_DIR))
    for (const { slug } of SECTIONS) expect(files.has(`${slug}.mdx`), slug).toBe(false)
  })

  for (const { heading } of SECTIONS) {
    it(`${heading} flags what is to be confirmed`, () => {
      expect(section(page, heading)).toMatch(/\*\*To be confirmed:\*\*/)
    })
  }

  it("states no fee amount and no specific license as fact", () => {
    expect(section(page, "Fees")).not.toMatch(/[$€£]\s?\d|\bUSD\b/)
    expect(section(page, "Licensing")).toMatch(/has not yet announced which license/)
  })

  it("describes the five review steps in order", () => {
    const steps = [...section(page, "Peer review").matchAll(/^\d\. \*\*([^*]+)\*\*/gm)].map((m) => m[1])
    expect(steps).toEqual(["Submission check.", "Editor screening.", "Review.", "Decision.", "Revision."])
  })

  it("keeps the Editorial board section, rendering the data-driven component", () => {
    expect(section(page, "Editorial board")).toContain("<EditorialBoard />")
  })
})

describe("sidebar order and sitemap", () => {
  const meta = JSON.parse(read("meta.json")) as { pages: string[] }

  it("lists the About Journal page first, with no pages for its sections", () => {
    expect(meta.pages[0]).toBe("index")
    for (const { slug } of SECTIONS) expect(meta.pages).not.toContain(slug)
  })

  it("has an mdx file for every page the sidebar lists", () => {
    const files = new Set(readdirSync(JOURNAL_DIR))
    for (const page of meta.pages) {
      expect(files.has(`${page}.mdx`) || files.has(page), page).toBe(true)
    }
  })

  it("puts every journal page in the docs sitemap", () => {
    const urls = meta.pages.map((page) => (page === "index" ? "/journal" : `/journal/${page}`))
    const sitemapped = docsSitemapEntries(urls).map((entry) => new URL(entry.url).pathname)
    expect(sitemapped).toContain("/journal")
    for (const { slug } of SECTIONS) expect(sitemapped).not.toContain(`/journal/${slug}`)
  })
})

describe("masthead navigation", () => {
  it("links About Journal and each section of the page by anchor", () => {
    const byLabel = Object.fromEntries(NAV.map((item) => [item.label, item.href]))
    expect(byLabel["About Journal"]).toBe("/journal")
    expect(byLabel["Call for Papers"]).toBe("#call-for-papers")
    for (const { slug, title } of SECTIONS) expect(byLabel[title]).toBe(`#${slug}`)
    expect(byLabel["Home"]).toBeUndefined()
  })
})

describe("old Call for Papers addresses", () => {
  it("308 to the Call for Papers section of About Journal", () => {
    for (const path of ["/docs/call-for-papers", "/docs/journal/call-for-papers"]) {
      expect(redirectFor(path), path).toEqual({ status: 308, destination: "/journal#call-for-papers" })
    }
  })

  it("serves /journal directly", () => {
    expect(redirectFor("/journal")).toBeNull()
  })

  it("308s the former Peer Review, Licensing, Fees and Editorial Board pages to their sections", () => {
    for (const { slug } of SECTIONS) {
      for (const base of ["/journal", "/docs/journal"]) {
        expect(redirectFor(`${base}/${slug}`), `${base}/${slug}`).toEqual({
          status: 308,
          destination: `/journal#${slug}`,
        })
      }
    }
  })

  it("keeps the anchors the redirects and masthead point at", () => {
    for (const { heading } of SECTIONS) expect(read("index.mdx")).toMatch(new RegExp(`^## ${heading}$`, "m"))
    expect(read("index.mdx")).toMatch(/^## Call for Papers$/m)
    expect(NAV.find((item) => item.label === "Call for Papers")?.href).toBe("#call-for-papers")
  })
})

describe("EditorialBoard", () => {
  it("ships with no invented people", () => {
    expect(EDITORIAL_BOARD).toEqual([])
  })

  it("shows the empty-state message when there are no members", () => {
    const html = renderToStaticMarkup(createElement(EditorialBoard, { members: [] }))
    expect(html).toContain(BOARD_EMPTY_MESSAGE)
    expect(html).toContain('role="status"')
    expect(html).not.toContain("<li")
  })

  it("renders name, role and affiliation from the data, as a labelled list", () => {
    const html = renderToStaticMarkup(
      createElement(EditorialBoard, {
        members: [{ name: "Test Person", role: "Test Role", affiliation: "Test Org", url: "https://example.com/p" }],
      }),
    )
    expect(html).toContain('aria-label="Editorial board members"')
    expect(html).toContain("Test Person")
    expect(html).toContain("Test Role")
    expect(html).toContain("Test Org")
    expect(html).toContain('href="https://example.com/p"')
    expect(html).not.toContain(BOARD_EMPTY_MESSAGE)
  })
})
