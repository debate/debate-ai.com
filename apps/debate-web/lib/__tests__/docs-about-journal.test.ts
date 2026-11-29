/**
 * @fileoverview Pins the journal's "About Journal" section: the former "Call
 * for Papers" page is titled About Journal, links to its four policy pages
 * (Peer Review, Licensing, Fees, Editorial Board), keeps the call for papers
 * under its own heading, and the old call-for-papers addresses 308 to that
 * heading. Every page has a title and description, is in the sidebar order
 * (`meta.json`) and so in the docs sitemap, and every gap in the journal's
 * policies is flagged on the page as "To be confirmed".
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
const JOURNAL_DIR = join(REPO_ROOT, "packages/debate-help-docs/content/docs/journal")
const read = (name: string) => readFileSync(join(JOURNAL_DIR, name), "utf8")
const frontmatter = (mdx: string, key: string) => mdx.match(new RegExp(`^${key}: (.+)$`, "m"))?.[1]

const SUB_PAGES = [
  { slug: "peer-review", title: "Peer Review" },
  { slug: "licensing", title: "Licensing" },
  { slug: "fees", title: "Fees" },
  { slug: "editorial-board", title: "Editorial Board" },
] as const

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

  it("links to all four policy pages", () => {
    for (const { slug } of SUB_PAGES) expect(page).toContain(`href="/docs/journal/${slug}"`)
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

describe("About Journal sub-pages", () => {
  for (const { slug, title } of SUB_PAGES) {
    it(`${slug} has the title "${title}", a description and an icon`, () => {
      const mdx = read(`${slug}.mdx`)
      expect(frontmatter(mdx, "title")).toBe(title)
      expect(frontmatter(mdx, "description")!.length).toBeGreaterThan(40)
      expect(frontmatter(mdx, "icon")).toBeTruthy()
    })

    it(`${slug} links back to the journal and flags what is to be confirmed`, () => {
      const mdx = read(`${slug}.mdx`)
      expect(mdx).toContain("](/docs/journal)")
      expect(mdx).toMatch(/\*\*To be confirmed:\*\*/)
    })
  }

  it("states no fee amount and no specific license as fact", () => {
    expect(read("fees.mdx")).not.toMatch(/[$€£]\s?\d|\bUSD\b/)
    expect(read("licensing.mdx")).toMatch(/has not yet announced which license/)
  })

  it("describes the five review steps in order", () => {
    const steps = [...read("peer-review.mdx").matchAll(/^\d\. \*\*([^*]+)\*\*/gm)].map((m) => m[1])
    expect(steps).toEqual(["Submission check.", "Editor screening.", "Review.", "Decision.", "Revision."])
  })

  it("the Editorial Board page renders the data-driven component", () => {
    expect(read("editorial-board.mdx")).toContain("<EditorialBoard />")
  })
})

describe("sidebar order and sitemap", () => {
  const meta = JSON.parse(read("meta.json")) as { pages: string[] }

  it("lists the About Journal page first, then the four pages as children", () => {
    expect(meta.pages.slice(0, 5)).toEqual(["index", ...SUB_PAGES.map((p) => p.slug)])
  })

  it("has an mdx file for every page the sidebar lists", () => {
    const files = new Set(readdirSync(JOURNAL_DIR))
    for (const page of meta.pages) {
      expect(files.has(`${page}.mdx`) || files.has(page), page).toBe(true)
    }
  })

  it("puts every journal page in the docs sitemap", () => {
    const urls = meta.pages.map((page) => (page === "index" ? "/docs/journal" : `/docs/journal/${page}`))
    const sitemapped = docsSitemapEntries(urls).map((entry) => new URL(entry.url).pathname)
    for (const { slug } of SUB_PAGES) expect(sitemapped).toContain(`/docs/journal/${slug}`)
    expect(sitemapped).toContain("/docs/journal")
  })
})

describe("masthead navigation", () => {
  it("links About Journal, the Call for Papers section and the four pages", () => {
    const byLabel = Object.fromEntries(NAV.map((item) => [item.label, item.href]))
    expect(byLabel["About Journal"]).toBe("/docs/journal")
    expect(byLabel["Call for Papers"]).toBe("#call-for-papers")
    for (const { slug, title } of SUB_PAGES) expect(byLabel[title]).toBe(`/docs/journal/${slug}`)
    expect(byLabel["Home"]).toBeUndefined()
  })
})

describe("old Call for Papers addresses", () => {
  it("308 to the Call for Papers section of About Journal", () => {
    for (const path of ["/docs/call-for-papers", "/docs/journal/call-for-papers"]) {
      expect(redirectFor(path), path).toEqual({ status: 308, destination: "/docs/journal#call-for-papers" })
    }
  })

  it("serves /docs/journal and its new pages directly", () => {
    for (const path of ["/docs/journal", ...SUB_PAGES.map((p) => `/docs/journal/${p.slug}`)]) {
      expect(redirectFor(path), path).toBeNull()
    }
  })

  it("keeps the #call-for-papers anchor on the page", () => {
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
