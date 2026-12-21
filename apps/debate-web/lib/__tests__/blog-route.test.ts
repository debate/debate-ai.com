/**
 * @fileoverview Pins the product blog at `/blog`: app routes re-export the
 * help-docs modules, posts live in `content/blog` (not the docs or journal
 * collections), and the shell treats `/blog` like `/docs`.
 */
import { existsSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { isDocsPath } from "@debate-ai/webview/lib/layout/frame-navigation"
import { isDocsRoute } from "@debate-ai/videos/src/components/navigation/sidebar-nav/DocsNavTree"
import { BLOG_BASE_PATH, isBlogPath } from "../../../../packages/platform/debate-help-docs/lib/fumadocs/base-path"
import { canonicalUrlFor } from "@/lib/seo/canonical-link"
import { isExemptPath } from "@/lib/turnstile/request-filter"
import nextConfig from "../../next.config.mjs"

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..")
const HELP_DOCS = join(REPO_ROOT, "packages/platform/debate-help-docs")
const BLOG_CONTENT = join(HELP_DOCS, "content/blog")
const APP_BLOG = join(REPO_ROOT, "apps/debate-web/app/blog")

describe("/blog collection", () => {
  it("stores posts under content/blog, separate from docs and the journal", () => {
    expect(existsSync(join(BLOG_CONTENT, "debate-ai-this-season.mdx"))).toBe(true)
    expect(existsSync(join(HELP_DOCS, "content/docs/blog"))).toBe(false)
    expect(existsSync(join(HELP_DOCS, "content/docs/journal/debate-ai-this-season.mdx"))).toBe(false)
    const config = readFileSync(join(HELP_DOCS, "source.config.ts"), "utf8")
    expect(config).toContain("./content/blog")
    expect(config).toContain("blogPageSchema")
  })

  it("does not use the hello-world sample as the only post", () => {
    const post = readFileSync(join(BLOG_CONTENT, "debate-ai-this-season.mdx"), "utf8")
    expect(post).toMatch(/title: Debate AI this season/)
    expect(post).not.toMatch(/title: Hello World/)
  })
})

describe("/blog routes", () => {
  it("mounts list, post, and tag pages from help-docs route modules", () => {
    const mounts: [string, string][] = [
      ["layout.tsx", "@debate-ai/help-docs/routes/blog-layout"],
      ["page.tsx", "@debate-ai/help-docs/routes/blog-index"],
      ["[slug]/page.tsx", "@debate-ai/help-docs/routes/blog-page"],
      ["tags/page.tsx", "@debate-ai/help-docs/routes/blog-tags-page"],
      ["tags/[tag]/page.tsx", "@debate-ai/help-docs/routes/blog-tag-page"],
    ]
    const exportsMap = JSON.parse(readFileSync(join(HELP_DOCS, "package.json"), "utf8")).exports
    for (const [file, spec] of mounts) {
      expect(readFileSync(join(APP_BLOG, file), "utf8"), file).toContain(spec)
      const key = `./${spec.replace("@debate-ai/help-docs/", "")}`
      expect(exportsMap[key], key).toBeTruthy()
    }
  })

  it("uses the Fumadocs blog UI on the post page", () => {
    const route = readFileSync(join(HELP_DOCS, "routes/blog-page.tsx"), "utf8")
    expect(route).not.toContain("BlogCards")
    expect(route).toContain("BlogPostNav")
    expect(route).toContain("findPost")
    expect(route).not.toMatch(/LastRevised|Last revised/)
  })

  it("places list, post, and tag pages in the notebook layout's main column", () => {
    const ui = readFileSync(join(HELP_DOCS, "components/blog/index.tsx"), "utf8")
    expect(ui).toContain("[grid-area:main]")
    expect(ui).toContain('id="nd-page"')
    for (const file of ["blog-index.tsx", "blog-tags-page.tsx", "blog-tag-page.tsx"]) {
      expect(readFileSync(join(HELP_DOCS, "routes", file), "utf8"), file).toContain("BlogMain")
    }
    expect(ui).toMatch(/function BlogPage[\s\S]*BlogMain/)
  })
})

describe("/blog chrome", () => {
  it("recognises blog paths", () => {
    expect(BLOG_BASE_PATH).toBe("/blog")
    expect(isBlogPath("/blog")).toBe(true)
    expect(isBlogPath("/blog/tags/product")).toBe(true)
    expect(isBlogPath("/blogger")).toBe(false)
    expect(isBlogPath("/docs/blog")).toBe(false)
  })

  it("renders in the docs' app chrome, like /docs", () => {
    for (const path of ["/blog", "/blog/debate-ai-this-season", "/blog/tags"]) {
      expect(isDocsPath(path), path).toBe(true)
      expect(isDocsRoute(path), path).toBe(true)
    }
    expect(isDocsPath("/blogger")).toBe(false)
    expect(isDocsRoute("/blogger")).toBe(false)
  })

  it("is public reading: the bot challenge never interrupts it", () => {
    expect(isExemptPath("/blog")).toBe(true)
    expect(isExemptPath("/blog/debate-ai-this-season")).toBe(true)
    expect(isExemptPath("/blog/tags/product")).toBe(true)
  })

  it("is canonical at https://d.ebate.app/blog", () => {
    expect(canonicalUrlFor("https://debate-ai.com/blog?utm_source=x")).toBe("https://d.ebate.app/blog")
    expect(canonicalUrlFor("https://d.ebate.app/blog/")).toBe("https://d.ebate.app/blog")
  })

  it("is linked from the homepage Learn menu and the site footer", () => {
    const homepage = readFileSync(
      join(REPO_ROOT, "packages/platform/debate-webview/src/components/layout/homepage-header/homepage-nav.ts"),
      "utf8",
    )
    const footer = readFileSync(
      join(REPO_ROOT, "packages/platform/debate-webview/src/components/layout/footer/SiteFooter.tsx"),
      "utf8",
    )
    expect(homepage).toContain('href: "/blog"')
    expect(footer).toContain('"/docs"')
  })

  it("allows the remote image hosts the first posts and authors use", () => {
    const hosts = nextConfig.images?.remotePatterns?.map((pattern) => pattern.hostname) ?? []
    expect(hosts).toEqual(
      expect.arrayContaining([
        "avatars.githubusercontent.com",
        "opengraph.githubassets.com",
        "github.com",
      ]),
    )
  })
})
