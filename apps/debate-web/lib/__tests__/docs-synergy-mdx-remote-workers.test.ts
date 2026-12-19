/**
 * @fileoverview Synergy journal papers are SQL-only in production: bodies are
 * not in the Vite/RSC graph. The Worker compiles with `compileFile` (no
 * AsyncFunction) and the browser runs `executeMdxSync` — same split as Shared
 * Cites. Falling back to filesystem MDX is gone (stubs have no body).
 */
import { readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vite-plus/test"

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..")
const DOCS_PAGE = join(REPO_ROOT, "packages/platform/debate-help-docs/routes/docs-page.tsx")
const COMPILE = join(REPO_ROOT, "packages/platform/debate-help-docs/lib/synergy-slayer/compile.ts")
const REMOTE_BODY = join(
  REPO_ROOT,
  "packages/platform/debate-help-docs/components/guides/synergy-slayer-remote-body.tsx",
)
const CRITIQUES_REF = join(
  REPO_ROOT,
  "packages/platform/debate-help-docs/content/docs/journal/critiques/references.mdx",
)

describe("Synergy MDX remote on Workers", () => {
  it("docs-page compiles SQL MDX with compileFile and renders via the client body", () => {
    const source = readFileSync(DOCS_PAGE, "utf8")
    expect(source).toContain("compileSynergySlayerMdxFile")
    expect(source).toContain("SynergySlayerRemoteBody")
    expect(source).not.toMatch(/mdxRemoteRuntimeEvalSupported\(\)\s*\)\s*return null/)
    expect(source).toContain("synergySlayerSqlLookupSlugs")
  })

  it("compileFile path is documented as Workers-safe; full compile still guards AsyncFunction", () => {
    const source = readFileSync(COMPILE, "utf8")
    expect(source).toContain("compileSynergySlayerMdxFile")
    expect(source).toContain("compileFile")
    expect(source).toContain("Code generation from strings disallowed")
    expect(source).toMatch(/export async function compileSynergySlayerMdxFile/)
    // No Shiki on the Worker for Synergy SQL MDX (grammars are dropped from upload).
    expect(source).toMatch(/rehypeCodeOptions:\s*false/)
  })

  it("client body uses executeMdxSync", () => {
    const source = readFileSync(REMOTE_BODY, "utf8")
    expect(source).toContain("executeMdxSync")
    expect(source).toContain("\"use client\"")
  })

  it("content/docs Synergy references stubs stay tiny (body lives in journal-mdx + D1)", () => {
    const stub = readFileSync(CRITIQUES_REF, "utf8")
    expect(stub.length).toBeLessThan(1024)
    expect(stub).toMatch(/Body served from D1/)
  })
})
