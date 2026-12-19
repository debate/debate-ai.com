/**
 * @fileoverview Pins the journal's "About Journal" page and its companion
 * "Call for Papers" page. About Journal is the journal overview plus the
 * paper cards and issue contents. Everything authors need lives on
 * /journal/call-for-papers: the call for papers, Scope and article types,
 * Contributor notes, Site format, How to submit, Submissions, Peer review,
 * Licensing, Fees and Reading tools (anchors #scope-and-article-types,
 * #how-to-submit, #peer-review, #licensing, #fees, #reading-tools, ...).
 * The former Editorial board section and its placeholder copy are gone; old
 * /editorial-board addresses 308 to the Call for Papers page. The other
 * former policy pages are gone from the content, sidebar order and sitemap,
 * their old addresses 308 to the section anchors on the Call for Papers
 * page, the masthead links to those anchors, and old fragments on /journal
 * (including #reading-tools) are forwarded to the Call for Papers page.
 *
 * Lives here because debate-help-docs is not a Vitest project of its own.
 */
import { readFileSync, readdirSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vite-plus/test"
import { matchRedirect, requestContextFromRequest } from "vinext/config/config-matchers"
import {
  VOLUME_1_PAPERS,
  JOURNAL_CITATION,
  publishedLabel,
  WORDS_PER_PAGE,
  pagesLabel,
  paperCounts,
  paperMeta,
  presumedPageRanges,
  presumedPages,
  referencesLabel,
  volumeLabel,
  wordsLabel,
} from "../../../../packages/platform/debate-help-docs/lib/journal/paper-counts"
import { NAV } from "../../../../packages/platform/debate-help-docs/components/guides/journal-masthead"
import { docsSitemapEntries } from "@/lib/seo/sitemap"
import nextConfig from "../../next.config.mjs"

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..")
const JOURNAL_DIR = join(REPO_ROOT, "packages/platform/debate-help-docs/content/docs/journal")
const read = (name: string) => readFileSync(join(JOURNAL_DIR, name), "utf8")
const CFP_URL = "/journal/call-for-papers"
const MOVED_IDS = [
  "call-for-papers",
  "contributor-notes",
  "site-format",
  "submissions",
  "scope-and-article-types",
  "how-to-submit",
  "peer-review",
  "licensing",
  "fees",
  "editorial-board",
  "reading-tools",
] as const
const frontmatter = (mdx: string, key: string) => mdx.match(new RegExp(`^${key}: (.+)$`, "m"))?.[1]

/** Policy sections that still live on the Call for Papers page. */
const SECTIONS = [
  { slug: "peer-review", title: "Peer Review", heading: "Peer review" },
  { slug: "licensing", title: "Licensing", heading: "Licensing" },
  { slug: "fees", title: "Fees", heading: "Fees" },
] as const

/** Former standalone pages whose old URLs still redirect (Editorial Board has no section). */
const REDIRECTED_SECTIONS = [
  ...SECTIONS,
  { slug: "editorial-board", title: "Editorial Board", heading: "Editorial board" },
] as const

const MOVED_HEADINGS = [
  "Scope and article types",
  "How to submit",
  "Peer review",
  "Licensing",
  "Fees",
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
    expect(frontmatter(page, "description")).toMatch(/overview of the journal/)
  })

  it("no longer lists the moved sections in its description", () => {
    expect(frontmatter(page, "description")).not.toMatch(/scope|article types|submission|peer review|licensing|fees/i)
  })

  it("no longer carries the Call for Papers title or describes the call", () => {
    expect(frontmatter(page, "title")).not.toMatch(/Call for Papers/i)
    expect(frontmatter(page, "description")).not.toMatch(/call for papers/i)
  })

  it("moved Scope, How to submit, Peer review, Licensing and Fees to the Call for Papers page", () => {
    for (const heading of MOVED_HEADINGS) expect(page, heading).not.toMatch(new RegExp(`^## ${heading}$`, "m"))
    expect(page).not.toContain("<EditorialBoard")
    expect(page).not.toMatch(/^## Editorial board$/m)
    expect(page).not.toMatch(/Full paper \| 5,000 to 40,000 words/)
  })

  it("no longer links to separate policy pages or the Journal policies cards", () => {
    for (const { slug } of REDIRECTED_SECTIONS) expect(page).not.toContain(`/journal/${slug}`)
    expect(page).not.toContain("## Journal policies")
  })

  it("has no bare-anchor links to the moved sections", () => {
    for (const id of MOVED_IDS) expect(page).not.toContain(`](#${id})`)
  })

  it("keeps the issue contents and papers index, and no longer carries Reading tools", () => {
    expect(page).toMatch(/^## Synergy Slayer$/m)
    expect(page).toMatch(/^## Issue contents$/m)
    expect(page).not.toMatch(/^## Reading tools$/m)
  })

  it("no longer carries the How the papers fit together section or its table", () => {
    expect(page).not.toMatch(/^#+ How the papers fit together$/m)
    expect(page).not.toContain("| Paper | Answers | Core claim |")
    expect(page).not.toContain("#how-the-papers-fit-together")
  })

  it("moved the call for papers and the format sections to the Call for Papers page", () => {
    for (const heading of ["Call for Papers", "Contributor notes", "Site format", "Submissions"]) {
      expect(page, heading).not.toMatch(new RegExp(`^## ${heading}$`, "m"))
    }
  })

  it("forwards the old moved anchors to the Call for Papers page", () => {
    expect(page).toContain(`to="${CFP_URL}"`)
    for (const id of MOVED_IDS) expect(page).toContain(`'${id}'`)
  })
})

describe("Call for Papers page", () => {
  const page = read("call-for-papers.mdx")

  it("is titled Call for Papers, with a description and an icon", () => {
    expect(frontmatter(page, "title")).toBe("Call for Papers")
    expect(frontmatter(page, "description")).toMatch(/call for papers/i)
    expect(frontmatter(page, "icon")).toBe("Megaphone")
  })

  it("holds the call for papers, contributor notes, site format and submissions as sections", () => {
    for (const heading of ["Call for Papers", "Contributor notes", "Site format", "Submissions"]) {
      expect(page, heading).toMatch(new RegExp(`^## ${heading}$`, "m"))
    }
  })

  it("holds Scope, How to submit, Peer review, Licensing and Fees as sections", () => {
    for (const heading of MOVED_HEADINGS) expect(page, heading).toMatch(new RegExp(`^## ${heading}$`, "m"))
    expect(page).not.toMatch(/^## Editorial board$/m)
  })

  it("orders the sections: call, scope, notes, format, how to submit, submissions, policies, then reading tools", () => {
    const order = [...page.matchAll(/^## (.+)$/gm)].map((m) => m[1])
    expect(order).toEqual([
      "Call for Papers",
      "Scope and article types",
      "Contributor notes",
      "Site format",
      "How to submit",
      "Submissions",
      "Peer review",
      "Licensing",
      "Fees",
      "Reading tools",
    ])
  })

  it("holds Reading tools with the marks menu, header-bar tools and key shortcuts", () => {
    const tools = section(page, "Reading tools")
    expect(tools).toMatch(/Each paper's pages carry the same reading tools/)
    expect(tools).toMatch(/\*\*Marks\*\* menu/)
    expect(tools).toMatch(/\*\*Underline\*\*/)
    expect(tools).toMatch(/\*\*Highlight\*\*/)
    expect(tools).toMatch(/\*\*Lowlight\*\*/)
    expect(tools).toMatch(/\*\*Emphasize words\*\*/)
    expect(tools).toMatch(/\*\*Minimize unread\*\*/)
    expect(tools).toMatch(/\*\*AI highlight & underline\*\*/)
    expect(tools).toMatch(/\*\*Reset to default highlighting\*\*/)
    expect(tools).toMatch(/\*\*Remove all marks\*\*/)
    expect(tools).toMatch(/\*\*Read aloud\*\*/)
    expect(tools).toMatch(/\*\*Hover citation cards\*\*/)
    expect(tools).toMatch(/\*\*References\*\*/)
    expect(tools).toMatch(/\*\*Info\*\*/)
    expect(tools).toMatch(/The tools sit in the header bar/)
  })

  it("overviews scope, article types and submission instructions", () => {
    expect(page).toMatch(/Full paper \| Averages 5,000 to 40,000 words/)
    expect(page).toMatch(/Research note \| Averages 2,000 to 5,000 words/)
    expect(page).toContain("- **Average length.** Full papers average 5,000 to 40,000 words; research notes average 2,000 to 5,000 words.")
    expect(page).toContain("support@debate-ai.com")
  })

  it("keeps the call for papers with its deadline, topics and submission link", () => {
    const cfp = section(page, "Call for Papers")
    expect(cfp).toMatch(/Volume 1 \(2027\)/)
    expect(cfp).not.toMatch(/Volume 2/)
    expect(cfp).toMatch(/Rolling, no fixed date/)
    expect(cfp).toMatch(/Topics of interest/)
    expect(cfp).toMatch(/theory-of-debate/)
    expect(cfp).toContain("mailto:support@debate-ai.com")
    // Theory-of-debate topics sit at the bottom of Open call details, after the details table.
    expect(cfp.indexOf("| Volume | 1 (2027) |")).toBeLessThan(cfp.indexOf("Topics of interest"))
  })

  it("frames every tournament as a call for papers, with only GOAT videos automatically qualified", () => {
    const cfp = section(page, "Call for Papers")
    expect(frontmatter(page, "description")).toMatch(/every debate tournament is a call for papers/i)
    expect(frontmatter(page, "description")).toMatch(/GOAT \(Hall of Fame\) status/)
    expect(frontmatter(page, "description")).not.toMatch(/Like status/)
    expect(cfp).toContain("==Every debate tournament is a call for papers.==")
    expect(cfp).toMatch(/^### GOAT videos are automatically qualified$/m)
    expect(cfp).toMatch(/What you did \| What is automatically qualified/)
    expect(cfp).toMatch(/A round video earns GOAT status/)
    expect(cfp).not.toMatch(/A round video earns Like status/)
    expect(cfp).toMatch(/Like status on a round video does not qualify/)
    expect(cfp).toMatch(/fold into the same GOAT standard/)
    expect(cfp).not.toMatch(/GOAT or Like/)
    expect(cfp).not.toMatch(/GOAT or Liked/)
    expect(cfp).toMatch(/affirmative or the negative/)
    expect(cfp).toMatch(/\*\*Affirmative arguments\*\*/)
    expect(cfp).toMatch(/\*\*Negative arguments\*\*/)
    expect(cfp).toMatch(/^### From a qualified argument to a paper$/m)
    expect(cfp).not.toContain("The journal charges no fees at any step")
    expect(cfp).not.toMatch(/see \[Fees\]\(#fees\)/)
  })

  it("describes the editorial process as the world's most competitive, tied to the tournament framing", () => {
    const intro = section(page, "Call for Papers")
    const review = section(page, "Peer review")
    for (const text of [intro, review]) {
      expect(text).toMatch(/world's most competitive peer-review process/)
      expect(text).toMatch(/best judges and peers/)
      expect(text).toMatch(/all known literature/)
    }
    expect(intro).toMatch(/round after round/)
    expect(review).toMatch(/Judges and peers/)
    expect(review).toMatch(/full body of known literature/)
    expect(review).toMatch(/GOAT \(Hall of Fame\) round video/)
    expect(review).not.toMatch(/Liked round video/)
  })

  it("links its own sections by same-page anchor, never by /journal#anchor", () => {
    expect(page).toContain("](#contributor-notes)")
    expect(page).toContain("](#site-format)")
    for (const slug of ["peer-review", "licensing", "fees"]) {
      expect(page).toContain(`](#${slug})`)
    }
    expect(page).not.toMatch(/\]\(\/journal#/)
    expect(page).not.toContain(`](${CFP_URL}#`)
  })

  it("is not a paper: no references page and no masthead", () => {
    const files = new Set(readdirSync(JOURNAL_DIR))
    expect(files.has("call-for-papers")).toBe(false)
    expect(page).not.toContain("<JournalMasthead")
  })

  it("omits the Editorial board section and its placeholder copy", () => {
    expect(page).not.toMatch(/^## Editorial board$/m)
    expect(page).not.toContain("<EditorialBoard")
    expect(page).not.toMatch(/editorial board lists the people who oversee/i)
    expect(page).not.toMatch(/editorial board has not been announced yet/i)
  })
})

describe("Volume 1 paper card badges", () => {
  const page = read("index.mdx")
  const cards = [...page.matchAll(/<JournalPaperCard\n([\s\S]*?)\n  <\/JournalPaperCard>/g)].map((m) => m[1]!)

  const badge = (card: string, kind: "volume" | "published" | "pages" | "words" | "references") =>
    card.match(new RegExp(`<span className="journal-badge" data-badge="${kind}">([^<]+)</span>`))?.[1]

  const slugOf = (card: string) => card.match(/href="\/journal\/([^"]+)"/)![1]!
  const textOf = (html: string) => html.replace(/<[^>]+>/g, "")

  it("has a card for each of the five papers, in the papers index order", () => {
    expect(cards.map(slugOf)).toEqual([
      "collective-consciousness",
      "critiques",
      "critical-theory",
      "intrinsicness",
      "activism",
    ])
    expect(cards.map(slugOf)).toEqual([...VOLUME_1_PAPERS])
  })

  it("shows each paper's word count and reference count, matching its source MDX", () => {
    for (const card of cards) {
      const slug = card.match(/href="\/journal\/([^"]+)"/)![1]!
      const counts = paperCounts(slug)
      expect(badge(card, "words"), `${slug} words`).toBe(wordsLabel(counts.words))
      expect(badge(card, "references"), `${slug} references`).toBe(referencesLabel(counts.references))
    }
  })

  it("does not show a volume, issue or page line on the paper cards", () => {
    expect(volumeLabel()).toBe("Volume 1, Issue 1")
    expect(pagesLabel({ first: 1, last: 16 })).toBe("pp. 1–16")
    for (const card of cards) {
      const slug = slugOf(card)
      expect(badge(card, "volume"), slug).toBeUndefined()
      expect(badge(card, "pages"), slug).toBeUndefined()
      expect(card, slug).not.toContain("(presumed)")
      expect(card, slug).not.toMatch(/Volume 1, Issue 1/)
      expect(card, slug).not.toMatch(/pp\. \d/)
    }
  })

  it("is a single Volume 1 (2027), with no Volume 2", () => {
    expect(page).toMatch(/^### Volume 1 \(2027\)$/m)
    expect(page).not.toMatch(/Volume 2|Volume 1 \(2026\)/)
    expect(JOURNAL_CITATION).toMatchObject({ volume: 1, issue: 1, year: 2027 })
  })

  it("shows each paper as published in 2027, with its original month and year kept beside it", () => {
    const original: Record<string, string> = {
      "critiques": "May 2026",
      "critical-theory": "May 2026",
      "intrinsicness": "June 2026",
      "activism": "June 2026",
      "collective-consciousness": "May 2026",
    }
    for (const card of cards) {
      const slug = slugOf(card)
      const meta = paperMeta(slug)
      expect(meta.publishedYear, `${slug} header year`).toBe(JOURNAL_CITATION.year)
      expect(meta.original, `${slug} original`).toBe(original[slug])
      expect(publishedLabel(meta)).toBe(`Published 2027 · Original: ${original[slug]}`)
      expect(badge(card, "published"), `${slug} published`).toBeUndefined()
    }
  })

  it("presumes 450 words a page, rounded up to whole pages, numbered consecutively from page 1", () => {
    expect(WORDS_PER_PAGE).toBe(450)
    expect(presumedPages(1)).toBe(1)
    expect(presumedPages(450)).toBe(1)
    expect(presumedPages(451)).toBe(2)
    const ranges = presumedPageRanges()
    let next = 1
    for (const slug of VOLUME_1_PAPERS) {
      const pages = Math.ceil(paperCounts(slug).words / WORDS_PER_PAGE)
      expect(ranges[slug], slug).toEqual({ first: next, last: next + pages - 1 })
      next += pages
    }
    expect(ranges[VOLUME_1_PAPERS[0]]!.first).toBe(1)
  })

  it("gives each card a Chicago citation with its DOI and page range, and a copy button that copies that citation", () => {
    const ranges = presumedPageRanges()
    for (const card of cards) {
      const slug = slugOf(card)
      const meta = paperMeta(slug)
      const html = card.match(/<p className="journal-citation-text" data-citation>(.+)<\/p>/)![1]!
      const copyText = card.match(/<CopyCitationButton text="([^"]+)" \/>/)![1]!
      expect(card.match(/title="([^"]+)"/)![1], `${slug} title`).toBe(meta.title)
      expect(textOf(html), `${slug} citation`).toBe(copyText)
      expect(copyText, slug).toContain(`: ${ranges[slug]!.first}–${ranges[slug]!.last}.`)
      expect(copyText, slug).not.toContain("(presumed)")
      expect(copyText.includes("https://doi.org/10.5281/zenodo."), `${slug} doi`).toBe(Boolean(meta.doi))
    }
  })

  it("credits the Debate AI Institute, not an individual, for every paper", () => {
    for (const slug of VOLUME_1_PAPERS) {
      expect(paperMeta(slug).author, slug).toBe("Debate AI Institute")
    }
    // Bodies live in journal-mdx. content/docs/journal holds frontmatter stubs so
    // the full MDX stays out of the Worker bundle.
    const paper = join(REPO_ROOT, "packages/platform/debate-help-docs/journal-mdx/collective-consciousness")
    expect(readFileSync(join(paper, "index.mdx"), "utf8")).toMatch(/^\*\*Debate AI Institute, /m)
    expect(readFileSync(join(paper, "conclusion.mdx"), "utf8")).not.toContain("Gulakov")
  })

  it("puts the Collective Consciousness paper first, starting at page 1 of Volume 1", () => {
    expect(VOLUME_1_PAPERS[0]).toBe("collective-consciousness")
    expect(presumedPageRanges()["collective-consciousness"]!.first).toBe(1)
    expect(cards[0]).toContain("On the Debate Singularity and Collective Consciousness")
    expect(cards[0]).not.toContain("(presumed)")
  })

  it("builds the badges as styled HTML pills, and keeps the titles, descriptions and updated text", () => {
    for (const card of cards) {
      expect(card).toContain('<div className="journal-badges">')
      expect(card).toMatch(/title="[^"]+"/)
      expect(card).toMatch(/description="[^"]+\. Updated (?:September|October|November) 2026\."/)
    }
  })

  it("styles the pills with theme tokens, so they show in light and dark mode", () => {
    const css = readFileSync(join(REPO_ROOT, "packages/platform/debate-help-docs/styles/docs.css"), "utf8")
    const pill = css.slice(css.indexOf(".journal-badge {"), css.indexOf("}", css.indexOf(".journal-badge {")))
    expect(pill).toContain("border-radius: 9999px")
    expect(pill).toContain("var(--color-fd-secondary)")
    expect(pill).toContain("var(--color-fd-secondary-foreground)")
    expect(pill).not.toMatch(/#[0-9a-f]{3,6}|rgb\(/i)
  })

  it("counts a paper with no references list as 0 references", () => {
    expect(referencesLabel(0)).toBe("0 references")
    expect(referencesLabel(1)).toBe("1 reference")
    expect(wordsLabel(7240)).toBe("7,240 words")
  })
})

describe("Call for Papers policy sections", () => {
  const page = read("call-for-papers.mdx")

  it("has no separate pages for the four sections", () => {
    const files = new Set(readdirSync(JOURNAL_DIR))
    for (const { slug } of SECTIONS) expect(files.has(`${slug}.mdx`), slug).toBe(false)
  })

  it("has no To be confirmed placeholders anywhere on the page", () => {
    expect(page).not.toMatch(/to be confirmed/i)
    expect(page).not.toMatch(/has not yet published/i)
    expect(page).not.toMatch(/editorial board has not been announced yet/i)
  })

  it("states that the journal charges no fees", () => {
    const fees = section(page, "Fees")
    expect(fees).toContain("**The journal charges no fees.**")
    expect(fees).toContain("There is no submission fee, no article processing charge, and no charge to read or download papers.")
    expect(fees).toContain("archived on Zenodo with a DOI")
    expect(fees).toContain("mailto:support@debate-ai.com")
    expect(fees).not.toMatch(/not yet published a fee policy/)
    expect(fees).not.toMatch(/[$€£]\s?\d|\bUSD\b/)
  })

  it("publishes papers under CC BY-NC", () => {
    const licensing = section(page, "Licensing")
    expect(licensing).toMatch(
      /publishes its papers under \[CC BY-NC 4\.0\]\(https:\/\/creativecommons\.org\/licenses\/by-nc\/4\.0\/\) \(Attribution-NonCommercial\)/,
    )
    expect(licensing).not.toMatch(/has not yet announced which license/)
    expect(licensing).not.toMatch(/Which Creative Commons license \(or other license\) applies/)
    expect(licensing).not.toMatch(/NoDerivatives|\bND\b|not adapted/)
  })

  it("describes the five review steps in order", () => {
    const steps = [...section(page, "Peer review").matchAll(/^\d\. \*\*([^*]+)\*\*/gm)].map((m) => m[1])
    expect(steps).toEqual(["Submission check.", "Editor screening.", "Review.", "Decision.", "Revision."])
  })

  it("lists the six moved sections' key text verbatim", () => {
    expect(page).toContain("Questions about peer review, licensing or fees go to [support@debate-ai.com](mailto:support@debate-ai.com).")
    expect(page).toContain("| NonCommercial (NC) | Reuse is limited to non-commercial purposes. |")
    expect(page).toContain("The [Peer review](#peer-review) section describes the steps.")
  })

  it("omits the Editorial board section while no board is announced", () => {
    expect(page).not.toMatch(/^## Editorial board$/m)
    expect(page).not.toContain("<EditorialBoard")
  })
})

describe("sidebar order and sitemap", () => {
  const meta = JSON.parse(read("meta.json")) as { pages: string[] }
  /** The listed pages, then (for the "..." rest entry) every other page and paper folder on disk. */
  const allPages = () => {
    const listed = meta.pages.filter((page) => page !== "...")
    const rest = readdirSync(JOURNAL_DIR)
      .map((name) => name.replace(/\.mdx$/, ""))
      .filter((name) => name !== "meta.json" && !listed.includes(name))
      .sort()
    return meta.pages.includes("...") ? [...listed, ...rest] : listed
  }

  it("lists the About Journal page first, then Call for Papers, with no pages for its sections", () => {
    expect(meta.pages[0]).toBe("index")
    expect(meta.pages[1]).toBe("call-for-papers")
    for (const { slug } of REDIRECTED_SECTIONS) expect(meta.pages).not.toContain(slug)
  })

  it("has an mdx file for every page the sidebar lists", () => {
    const files = new Set(readdirSync(JOURNAL_DIR))
    for (const page of meta.pages.filter((name) => name !== "...")) {
      expect(files.has(`${page}.mdx`) || files.has(page), page).toBe(true)
    }
  })

  it("puts every journal page in the docs sitemap", () => {
    const urls = allPages().map((page) => (page === "index" ? "/journal" : `/journal/${page}`))
    const sitemapped = docsSitemapEntries(urls).map((entry) => new URL(entry.url).pathname)
    expect(sitemapped).toContain("/journal")
    expect(sitemapped).toContain(CFP_URL)
    for (const { slug } of REDIRECTED_SECTIONS) expect(sitemapped).not.toContain(`/journal/${slug}`)
  })
})

describe("masthead navigation", () => {
  it("links About Journal, its issue contents, and the Call for Papers page and each of its sections", () => {
    const byLabel = Object.fromEntries(NAV.map((item) => [item.label, item.href]))
    expect(byLabel["About Journal"]).toBe("/journal")
    expect(byLabel["Call for Papers"]).toBe(CFP_URL)
    expect(byLabel["Contributor Notes"]).toBe(`${CFP_URL}#contributor-notes`)
    expect(byLabel["Site Format"]).toBe(`${CFP_URL}#site-format`)
    expect(byLabel["Submissions"]).toBe(`${CFP_URL}#submissions`)
    expect(byLabel["Issue Contents"]).toBe("#issue-contents")
    for (const { slug, title } of SECTIONS) expect(byLabel[title]).toBe(`${CFP_URL}#${slug}`)
    expect(byLabel["Editorial Board"]).toBeUndefined()
    expect(byLabel["Home"]).toBeUndefined()
  })
})

describe("old Call for Papers addresses", () => {
  it("308 to the Call for Papers page", () => {
    for (const path of ["/docs/call-for-papers", "/docs/journal/call-for-papers"]) {
      expect(redirectFor(path), path).toEqual({ status: 308, destination: CFP_URL })
    }
  })

  it("serves the Call for Papers page directly", () => {
    expect(redirectFor(CFP_URL)).toBeNull()
  })

  it("serves /journal directly", () => {
    expect(redirectFor("/journal")).toBeNull()
  })

  it("308s the former Peer Review, Licensing and Fees pages to their sections", () => {
    for (const { slug } of SECTIONS) {
      for (const base of ["/journal", "/docs/journal"]) {
        expect(redirectFor(`${base}/${slug}`), `${base}/${slug}`).toEqual({
          status: 308,
          destination: `${CFP_URL}#${slug}`,
        })
      }
    }
  })

  it("308s the former Editorial Board page to the Call for Papers page", () => {
    for (const base of ["/journal", "/docs/journal"]) {
      expect(redirectFor(`${base}/editorial-board`), `${base}/editorial-board`).toEqual({
        status: 308,
        destination: CFP_URL,
      })
    }
  })

  it("308s /docs/journal to /journal", () => {
    expect(redirectFor("/docs/journal")).toEqual({ status: 308, destination: "/journal" })
  })

  it("keeps the anchors the redirects and masthead point at", () => {
    for (const id of ["Call for Papers", "Contributor notes", "Site format", "Submissions", ...MOVED_HEADINGS, "Reading tools"]) {
      expect(read("call-for-papers.mdx")).toMatch(new RegExp(`^## ${id}$`, "m"))
    }
    expect(read("call-for-papers.mdx")).not.toMatch(/^## Editorial board$/m)
  })
})
