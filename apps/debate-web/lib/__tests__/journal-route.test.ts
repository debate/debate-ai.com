/**
 * @fileoverview Pins the Journal of Argument Intelligence's address: it is served at
 * `/journal` (canonical `https://d.ebate.app/journal`), and every older
 * `/docs/journal…` address is a permanent (308) redirect there, in one hop.
 * Also pins the wiring that makes `/journal` render the journal pages: the
 * app route files, the URL the docs source gives a journal page, the app
 * shell treating `/journal` as docs, and the sitemap and canonical link.
 *
 * Lives here because debate-help-docs is not a Vitest project of its own.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vite-plus/test"
import { matchRedirect, requestContextFromRequest } from "vinext/config/config-matchers"
import { isDocsPath } from "@debate-ai/webview/lib/layout/frame-navigation"
import { isDocsRoute } from "@debate-ai/videos/src/components/navigation/sidebar-nav/DocsNavTree"
import {
  JOURNAL_BASE_PATH,
  contentFolderUrl,
  isJournalPath,
} from "../../../../packages/platform/debate-help-docs/lib/fumadocs/base-path"
import { canonicalUrlFor } from "@/lib/seo/canonical-link"
import { docsSitemapEntries } from "@/lib/seo/sitemap"
import { isExemptPath } from "@/lib/turnstile/request-filter"
import nextConfig from "../../next.config.mjs"

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..")
const HELP_DOCS = join(REPO_ROOT, "packages/platform/debate-help-docs")
const JOURNAL_CONTENT = join(HELP_DOCS, "content/docs/journal")
const ORIGIN = "https://d.ebate.app"

type Redirect = Parameters<typeof matchRedirect>[1][number]
const redirects = (await nextConfig.redirects!()) as Redirect[]
function redirectFor(path: string) {
  const url = new URL(path, ORIGIN)
  const match = matchRedirect(url.pathname, redirects, requestContextFromRequest(new Request(url)))
  return match ? { status: match.statusCode, destination: match.destination } : null
}

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (name === "node_modules" || name === ".source" || name === ".next") continue
    if (statSync(path).isDirectory()) yield* walk(path)
    else yield path
  }
}

describe("/docs/journal redirects to /journal", () => {
  it("308s the journal index", () => {
    expect(redirectFor("/docs/journal")).toEqual({ status: 308, destination: "/journal" })
  })

  it("308s every journal page, keeping its path", () => {
    for (const page of [
      "critiques",
      "critiques/references",
      "intrinsicness/index",
      "collective-consciousness/01-introduction",
    ]) {
      expect(redirectFor(`/docs/journal/${page}`), page).toEqual({ status: 308, destination: `/journal/${page}` })
    }
  })

  it("308s the renamed journal paper folders to their current names", () => {
    expect(redirectFor("/docs/journal/debate-ai-collective-consciousness/01-introduction")).toEqual({
      status: 308,
      destination: "/journal/collective-consciousness/01-introduction",
    })
    expect(redirectFor("/journal/synergy-slayer-diversity-activism/activism-forecloses-persuasion")).toEqual({
      status: 308,
      destination: "/journal/activism/activism-forecloses-persuasion",
    })
    expect(redirectFor("/journal/synergy-slayer-critiques/references")).toEqual({
      status: 308,
      destination: "/journal/critiques/references",
    })
    expect(redirectFor("/docs/journal/synergy-slayer-critical-theory/02-rejecting-the-system")).toEqual({
      status: 308,
      destination: "/journal/critical-theory/02-rejecting-the-system",
    })
    expect(redirectFor("/journal/synergy-slayer-intrinsicness")).toEqual({
      status: 308,
      destination: "/journal/intrinsicness",
    })
    expect(redirectFor("/journal/synergy-slayer-collective-consciousness/01-introduction")).toEqual({
      status: 308,
      destination: "/journal/collective-consciousness/01-introduction",
    })
  })

  it("308s the former peer-review, licensing and fees pages to their sections on /journal/call-for-papers", () => {
    for (const section of ["peer-review", "licensing", "fees"]) {
      for (const base of ["/journal", "/docs/journal", "/docs/papers", "/docs/publications"]) {
        expect(redirectFor(`${base}/${section}`), `${base}/${section}`).toEqual({
          status: 308,
          destination: `/journal/call-for-papers#${section}`,
        })
      }
    }
  })

  it("308s the former editorial-board page to /journal/call-for-papers", () => {
    for (const base of ["/journal", "/docs/journal", "/docs/papers", "/docs/publications"]) {
      expect(redirectFor(`${base}/editorial-board`), `${base}/editorial-board`).toEqual({
        status: 308,
        destination: "/journal/call-for-papers",
      })
    }
  })

  it("308s the pages that moved to the Critical Theory and Diversity Activism papers", () => {
    // Sources keep the folder names that were live when the pages moved.
    const moved = {
      "synergy-slayer-critiques/08-rejecting-the-system": "critical-theory/02-rejecting-the-system",
      "synergy-slayer-critiques/11-heidegger-calculative-thinking": "critical-theory/05-heidegger-calculative-thinking",
      "synergy-slayer-critiques/15-settler-colonialism": "critical-theory/09-settler-colonialism",
      "synergy-slayer-intrinsicness/activism-forecloses-persuasion": "activism/activism-forecloses-persuasion",
      "synergy-slayer-intrinsicness/outline": "intrinsicness",
    }
    for (const [from, to] of Object.entries(moved)) {
      for (const base of ["/journal", "/docs/journal"]) {
        expect(redirectFor(`${base}/${from}`), `${base}/${from}`).toEqual({ status: 308, destination: `/journal/${to}` })
      }
    }
  })

  it("lands every older journal address on /journal in a single hop", () => {
    const old = [
      "/docs/papers",
      "/docs/papers/peer-review",
      "/docs/journal/editorial-board",
      "/docs/publications",
      "/docs/call-for-papers",
      "/docs/journal/call-for-papers",
      "/docs/learn/critiques/synergy-slayer-critiques",
      "/docs/learn/critiques/synergy-slayer-critiques/03-nirvana-fallacy",
      "/docs/learn/counterplans/synergy-slayer-intrinsicness",
      "/docs/learn/resources/debate-ai-collective-consciousness",
      "/docs/publications/synergy-slayer-critiques/references",
      "/docs/journal/synergy-slayer-critiques/02-original-sin",
      "/docs/journal/synergy-slayer-critiques/12-heidegger-calculative-thinking",
      "/docs/journal/synergy-slayer-critiques/11-fear-of-death",
      "/docs/learn/critiques/synergy-slayer-critiques/11-rejecting-the-system",
      "/docs/learn/critiques/synergy-slayer-critiques/15-settler-colonialism",
      "/docs/learn/critiques/synergy-slayer-critiques/14-biopolitics",
      "/docs/publications/synergy-slayer-critiques/14-nietzsche",
      "/docs/learn/counterplans/synergy-slayer-intrinsicness/activism-forecloses-persuasion",
      "/docs/publications/synergy-slayer-intrinsicness/outline",
      "/journal/synergy-slayer-critiques/10-security-discourse",
      "/journal/synergy-slayer-activism/conclusion",
    ]
    for (const path of old) {
      const hop = redirectFor(path)
      expect(hop, path).not.toBeNull()
      expect(hop!.status, path).toBe(308)
      expect(hop!.destination, path).toMatch(/^\/journal(?:[/#]|$)/)
      expect(redirectFor(hop!.destination.split("#")[0]!), `${path} -> ${hop!.destination}`).toBeNull()
    }
  })

  it("serves /journal and its pages without a redirect", () => {
    for (const path of [
      "/journal",
      "/journal/critiques/references",
      "/journal/critiques/07-rainbow-coalition",
      "/journal/critical-theory/02-rejecting-the-system",
      "/journal/activism/activism-forecloses-persuasion",
    ]) {
      expect(redirectFor(path), path).toBeNull()
    }
  })

  it("leaves the rest of /docs alone", () => {
    for (const path of ["/docs", "/docs/features", "/docs/journalism", "/docs/journals/x"]) {
      expect(redirectFor(path), path).toBeNull()
    }
  })
})

describe("/journal route", () => {
  it("is mounted by an app route and layout that re-export the journal modules", () => {
    const page = join(REPO_ROOT, "apps/debate-web/app/journal/[[...slug]]/page.tsx")
    const layout = join(REPO_ROOT, "apps/debate-web/app/journal/layout.tsx")
    expect(readFileSync(page, "utf8")).toContain("@debate-ai/help-docs/routes/journal-page")
    expect(readFileSync(layout, "utf8")).toContain("@debate-ai/help-docs/routes/journal-layout")
    for (const module of ["journal-page.tsx", "journal-layout.tsx"]) {
      expect(existsSync(join(HELP_DOCS, "routes", module)), module).toBe(true)
    }
    const exportsMap = JSON.parse(readFileSync(join(HELP_DOCS, "package.json"), "utf8")).exports
    expect(exportsMap["./routes/journal-page"]).toBe("./routes/journal-page.tsx")
    expect(exportsMap["./routes/journal-layout"]).toBe("./routes/journal-layout.tsx")
  })

  it("lives under content/docs/journal inside the docs collection", () => {
    expect(existsSync(join(JOURNAL_CONTENT, "index.mdx"))).toBe(true)
    expect(existsSync(join(HELP_DOCS, "content/journal"))).toBe(false)
    const config = readFileSync(join(HELP_DOCS, "source.config.ts"), "utf8")
    expect(config).toContain("./content/docs")
    expect(config).not.toMatch(/export const journal = defineDocs\(/)
  })

  it("files the journal's pages under /journal in the docs source", () => {
    const source = readFileSync(join(HELP_DOCS, "lib/fumadocs/source.tsx"), "utf8")
    expect(source).toContain("JOURNAL_DIR")
    expect(source).toContain("JOURNAL_BASE_PATH")
    expect(JOURNAL_BASE_PATH).toBe("/journal")
  })

  it("gives content folders the journal's URL, and every other folder /docs", () => {
    expect(contentFolderUrl("journal")).toBe("/journal")
    expect(contentFolderUrl("journal/critiques/")).toBe("/journal/critiques")
    expect(contentFolderUrl("features/rounds")).toBe("/docs/features/rounds")
    expect(contentFolderUrl("journalism")).toBe("/docs/journalism")
  })

  it("recognises journal paths", () => {
    expect(isJournalPath("/journal")).toBe(true)
    expect(isJournalPath("/journal/critiques")).toBe(true)
    expect(isJournalPath("/journalism")).toBe(false)
    expect(isJournalPath("/docs/journal")).toBe(false)
  })

  it("renders in the docs' app chrome, like /docs", () => {
    for (const path of ["/journal", "/journal/critiques"]) {
      expect(isDocsPath(path), path).toBe(true)
      expect(isDocsRoute(path), path).toBe(true)
    }
    expect(isDocsPath("/journalism")).toBe(false)
    expect(isDocsRoute("/journalism")).toBe(false)
  })

  it("is public reading: the bot challenge never interrupts it", () => {
    expect(isExemptPath("/journal")).toBe(true)
    expect(isExemptPath("/journal/critiques")).toBe(true)
  })

  it("is canonical at https://d.ebate.app/journal", () => {
    expect(canonicalUrlFor("https://debate-ai.com/journal?utm_source=x")).toBe("https://d.ebate.app/journal")
    expect(canonicalUrlFor("https://d.ebate.app/journal/")).toBe("https://d.ebate.app/journal")
    expect(canonicalUrlFor("https://d.ebate.app/journal/critiques")).toBe("https://d.ebate.app/journal/critiques")
  })

  it("is listed in the sitemap at /journal", () => {
    const paths = docsSitemapEntries(["/docs", "/journal", "/journal/critiques"]).map((entry) => new URL(entry.url).pathname)
    expect(paths).toEqual(["/docs", "/journal", "/journal/critiques"])
  })
})

describe("nothing links to /docs/journal any more", () => {
  const SKIP = new Set([
    // The redirects themselves, and the tests that pin them.
    join(REPO_ROOT, "apps/debate-web/next.config.mjs"),
    join(REPO_ROOT, "apps/debate-web/lib/__tests__/journal-route.test.ts"),
    join(REPO_ROOT, "apps/debate-web/lib/__tests__/docs-about-journal.test.ts"),
    join(REPO_ROOT, "apps/debate-web/lib/__tests__/topic-starter-routes.test.ts"),
    // Explains, and handles, the old address.
    join(HELP_DOCS, "routes/docs-page.tsx"),
    join(HELP_DOCS, "routes/journal-page.tsx"),
    join(HELP_DOCS, "lib/reference-suggestions.ts"),
    // Explains / rewrites the old /docs/journal address the same way.
    join(HELP_DOCS, "lib/docs-edit-suggestions.ts"),
    join(HELP_DOCS, "test/docs-edit-suggestions.test.ts"),
  ])
  const roots = [
    join(HELP_DOCS, "content"),
    join(HELP_DOCS, "components"),
    join(HELP_DOCS, "lib"),
    join(HELP_DOCS, "routes"),
    join(HELP_DOCS, "test"),
    join(REPO_ROOT, "apps/debate-web/lib"),
    join(REPO_ROOT, "apps/debate-web/app"),
    join(REPO_ROOT, "packages/platform/debate-webview/src"),
    join(REPO_ROOT, "packages/platform/debate-webview/test"),
    join(REPO_ROOT, "packages/research/debate-reading-mode"),
    join(REPO_ROOT, "packages/videos/debate-videos/src"),
  ]

  it("in content, components, routes, libs, tests or the app", () => {
    const offenders: string[] = []
    for (const root of roots) {
      for (const file of walk(root)) {
        if (SKIP.has(file) || !/\.(mdx?|tsx?|json|mjs)$/.test(file) || file.endsWith(".d.ts")) continue
        // Filesystem paths under content/docs/journal are correct; bare /docs/journal URLs are not.
        const text = readFileSync(file, "utf8").replaceAll("content/docs/journal", "")
        if (text.includes("/docs/journal")) offenders.push(file.slice(REPO_ROOT.length + 1))
      }
    }
    expect(offenders).toEqual([])
  })
})
