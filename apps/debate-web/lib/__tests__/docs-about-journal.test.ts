/**
 * @fileoverview Pins the journal's "About Journal" section: the former "Call
 * for Papers" page is titled About Journal, carries the Peer review,
 * Licensing and Fees sections (formerly their own pages), keeps the call for
 * papers under its own heading, and the old call-for-papers, peer-review,
 * licensing, fees and editorial-board addresses 308 to this page. The page is
 * in the sidebar order (`meta.json`) and so in the docs sitemap, and every gap
 * in the journal's policies is flagged on the page as "To be confirmed".
 *
 * Lives here because debate-help-docs is not a Vitest project of its own.
 */
import { readFileSync, readdirSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { matchRedirect, requestContextFromRequest } from "vinext/config/config-matchers"
import { NAV } from "../../../../packages/debate-help-docs/components/guides/journal-masthead"
import { docsSitemapEntries } from "@/lib/seo/sitemap"
import nextConfig from "../../next.config.mjs"

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..")
const JOURNAL_DIR = join(REPO_ROOT, "packages/debate-help-docs/content/docs/journal")
const read = (name: string) => readFileSync(join(JOURNAL_DIR, name), "utf8")
const frontmatter = (mdx: string, key: string) => mdx.match(new RegExp(`^${key}: (.+)$`, "m"))?.[1]

const POLICY_SECTIONS = [
  { slug: "peer-review", heading: "Peer review", title: "Peer Review" },
  { slug: "licensing", heading: "Licensing", title: "Licensing" },
  { slug: "fees", heading: "Fees", title: "Fees" },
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

  it("carries the peer review, licensing and fees sections itself", () => {
    for (const { heading } of POLICY_SECTIONS) expect(page).toMatch(new RegExp(`^## ${heading}$`, "m"))
    expect(page).not.toContain("## Journal policies")
    expect(page).not.toMatch(/\/docs\/journal\/(peer-review|licensing|fees)/)
  })

  it("flags what is to be confirmed in each policy section", () => {
    for (const { heading } of POLICY_SECTIONS) {
      const start = page.indexOf(`\n## ${heading}\n`)
      const section = page.slice(start + 1, page.indexOf("\n## ", start + 1))
      expect(section, heading).toMatch(/\*\*To be confirmed:\*\*/)
    }
  })

  it("has no pages for the merged sections", () => {
    const files = new Set(readdirSync(JOURNAL_DIR))
    for (const name of ["peer-review", "licensing", "fees", "editorial-board"]) expect(files.has(`${name}.mdx`), name).toBe(false)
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

describe("About Journal policy sections", () => {
  const page = read("index.mdx")

  it("states no fee amount and no specific license as fact", () => {
    const fees = page.slice(page.indexOf("\n## Fees\n"), page.indexOf("\n## Synergy Slayer"))
    expect(fees).not.toMatch(/[$€£]\s?\d|\bUSD\b/)
    expect(page).toMatch(/has not yet announced which license/)
  })

  it("describes the five review steps in order", () => {
    const start = page.indexOf("\n## Peer review\n")
    const section = page.slice(start, page.indexOf("\n## Licensing"))
    const steps = [...section.matchAll(/^\d\. \*\*([^*]+)\*\*/gm)].map((m) => m[1])
    expect(steps).toEqual(["Submission check.", "Editor screening.", "Review.", "Decision.", "Revision."])
  })
})

describe("sidebar order and sitemap", () => {
  const meta = JSON.parse(read("meta.json")) as { pages: string[] }

  it("lists the About Journal page first, then the papers", () => {
    expect(meta.pages[0]).toBe("index")
    for (const { slug } of POLICY_SECTIONS) expect(meta.pages).not.toContain(slug)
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
    expect(sitemapped).toContain("/docs/journal")
  })
})

describe("masthead navigation", () => {
  it("links About Journal, the Call for Papers section and the three policy sections", () => {
    const byLabel = Object.fromEntries(NAV.map((item) => [item.label, item.href]))
    expect(byLabel["About Journal"]).toBe("/docs/journal")
    expect(byLabel["Call for Papers"]).toBe("#call-for-papers")
    for (const { slug, title } of POLICY_SECTIONS) expect(byLabel[title]).toBe(`#${slug}`)
    expect(byLabel["Home"]).toBeUndefined()
  })
})

describe("old Call for Papers addresses", () => {
  it("308 to the Call for Papers section of About Journal", () => {
    for (const path of ["/docs/call-for-papers", "/docs/journal/call-for-papers"]) {
      expect(redirectFor(path), path).toEqual({ status: 308, destination: "/docs/journal#call-for-papers" })
    }
  })

  it("308s the merged pages to their section of About Journal", () => {
    for (const { slug } of POLICY_SECTIONS) {
      expect(redirectFor(`/docs/journal/${slug}`), slug).toEqual({ status: 308, destination: `/docs/journal#${slug}` })
    }
    expect(redirectFor("/docs/journal/editorial-board")).toEqual({ status: 308, destination: "/docs/journal" })
  })

  it("serves /docs/journal directly", () => {
    expect(redirectFor("/docs/journal")).toBeNull()
  })

  it("keeps the #call-for-papers anchor on the page", () => {
    expect(read("index.mdx")).toMatch(/^## Call for Papers$/m)
    expect(NAV.find((item) => item.label === "Call for Papers")?.href).toBe("#call-for-papers")
  })
})
