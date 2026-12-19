/**
 * @fileoverview Pins the contributor entrypoints that link to `/docs/dev`.
 * Lives here because debate-help-docs is not its own Vitest project.
 */
import { readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vite-plus/test"

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..")
const HELP_DOCS = join(REPO_ROOT, "packages/platform/debate-help-docs")

describe("docs/dev hub links", () => {
  it("does not put Dev docs in the MDX Synergy controls toolbar", () => {
    // fumadocs `links` in layout.config render in `#nd-subnav` with the page tools.
    const layout = readFileSync(join(HELP_DOCS, "routes/layout.config.tsx"), "utf8")
    expect(layout).not.toContain("withDevBasePath")
    expect(layout).not.toContain("Dev docs")
    expect(layout).not.toMatch(/\blinks\s*:/)
  })

  it("lists Dev docs in customize-docs topLinks", () => {
    const config = readFileSync(join(HELP_DOCS, "lib/fumadocs/customize-docs.ts"), "utf8")
    expect(config).toContain('text: "Dev docs"')
    expect(config).toContain('url: "/docs/dev"')
  })

  it("lists Developer docs on the docs home What's here and Where to start tables", () => {
    const index = readFileSync(join(HELP_DOCS, "content/docs/features/index.mdx"), "utf8")
    expect(index).toContain("[Developer docs](/docs/dev)")
    expect(index).toContain("https://debate-ai.com/docs/dev")
  })

  it("links Dev docs from the docs welcome footer and hero", () => {
    const footer = readFileSync(join(HELP_DOCS, "components/DocsHomepage/footer.tsx"), "utf8")
    expect(footer).toContain('href="/docs/dev"')
    expect(footer).toContain("Developer docs")

    const hero = readFileSync(join(HELP_DOCS, "components/DocsHomepage/hero-section.tsx"), "utf8")
    expect(hero).toContain("withDevBasePath(\"/\")")
    expect(hero).toContain("Dev docs")
  })

  it("points the root README Contributing section at the developer docs", () => {
    const readme = readFileSync(join(REPO_ROOT, "README.md"), "utf8")
    expect(readme).toContain(
      "[Developer docs](https://debate-ai.com/docs/dev) — setup and deploy, database tables, package notes, and feature internals",
    )
    expect(readme).toContain('href="https://debate-ai.com/docs/dev"')
    expect(readme).toContain('alt="Developer docs"')
  })
})
