/**
 * @fileoverview Synergy SQL → `@fumadocs/mdx-remote` must not run on Cloudflare
 * Workers: mdx-remote evaluates compiled MDX with `AsyncFunction`, which
 * Workers reject (`EvalError: Code generation from strings disallowed`). That
 * became production React #441 on `/journal/critiques/*` and
 * `/journal/critical-theory/*` (D1-backed papers). The docs page skips remote
 * compile when eval is unavailable and falls back to filesystem MDX.
 */
import { readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..")
const DOCS_PAGE = join(REPO_ROOT, "packages/debate-help-docs/routes/docs-page.tsx")
const COMPILE = join(REPO_ROOT, "packages/debate-help-docs/lib/synergy-slayer/compile.ts")

describe("Synergy MDX remote on Workers", () => {
  it("docs-page skips mdx-remote when AsyncFunction eval is unavailable", () => {
    const source = readFileSync(DOCS_PAGE, "utf8")
    expect(source).toContain("mdxRemoteRuntimeEvalSupported")
    expect(source).toMatch(/if\s*\(\s*!mdxRemoteRuntimeEvalSupported\(\)\s*\)\s*return null/)
    expect(source).toContain("synergySlayerSqlLookupSlugs")
    expect(source).toContain("error instanceof EvalError")
  })

  it("compile documents the Workers EvalError → React #441 failure mode", () => {
    const source = readFileSync(COMPILE, "utf8")
    expect(source).toContain("Code generation from strings disallowed")
    expect(source).toContain("React error #441")
    expect(source).toContain("mdxRemoteRuntimeEvalSupported")
    expect(source).toMatch(/if\s*\(\s*!mdxRemoteRuntimeEvalSupported\(\)\s*\)/)
  })
})
