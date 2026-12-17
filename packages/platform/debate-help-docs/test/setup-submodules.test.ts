import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

// Without the rankings submodule, typecheck and a few hundred test files fail to resolve
// `@debate-ai/rankings`. The setup docs must tell a fresh clone to fetch every submodule.
const pkgRoot = import.meta.dirname.replace(/\/test$/, "")
// packages/platform/debate-help-docs → repo root
const repoRoot = join(pkgRoot, "..", "..", "..")
const read = (path: string) => readFileSync(path, "utf8")

/** Paths of every submodule declared in a `.gitmodules` file. */
function submodulePaths(gitmodules: string): string[] {
  return [...gitmodules.matchAll(/^\s*path\s*=\s*(\S+)\s*$/gm)].map((m) => m[1])
}

const SETUP_DOCS = {
  // Folded into deploy.md when local-development.md was removed (d4cc02acf).
  "dev-docs Run it locally": join(pkgRoot, "dev-docs/setup/deploy.md"),
  "CONTRIBUTING.md": join(repoRoot, "CONTRIBUTING.md"),
}

describe("submodulePaths", () => {
  it("reads each path line", () => {
    const file = '[submodule "a"]\n\tpath = packages/a\n\turl = x\n[submodule "b"]\n  path = vendor/b\n'
    expect(submodulePaths(file)).toEqual(["packages/a", "vendor/b"])
  })

  it("returns nothing for an empty file", () => {
    expect(submodulePaths("")).toEqual([])
  })
})

describe("setup docs and git submodules", () => {
  const paths = submodulePaths(read(join(repoRoot, ".gitmodules")))

  it("finds the rankings data submodule in .gitmodules", () => {
    expect(paths).toContain("packages/rankings/debate-rankings-sync-data")
  })

  it.each(Object.entries(SETUP_DOCS))("%s tells a fresh clone to init submodules before installing", (_, file) => {
    const doc = read(file)
    const init = doc.indexOf("git submodule update --init")
    expect(init).toBeGreaterThanOrEqual(0)
    expect(init).toBeLessThan(doc.indexOf("bun install"))
  })

  it("Run it locally names every submodule path", () => {
    const doc = read(SETUP_DOCS["dev-docs Run it locally"])
    for (const path of paths) expect(doc).toContain(path)
  })
})
