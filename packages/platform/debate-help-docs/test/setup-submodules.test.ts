import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vite-plus/test"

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

/**
 * Mode-160000 paths recorded in the git index (gitlinks). Cloudflare Workers Builds
 * runs a recursive submodule update on clone; a gitlink with no `.gitmodules` URL
 * fails the whole build with "error occurred while updating repository submodules".
 *
 * Scoped to `packages/` so Node's default 1 MiB exec buffer is enough (a full
 * `git ls-files -s` of this monorepo is ~1.2 MiB and throws ENOBUFS).
 */
function gitlinkPaths(cwd: string): string[] {
  const out = execFileSync("git", ["ls-files", "-s", "--", "packages/"], {
    cwd,
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  })
  return out
    .split("\n")
    .filter((line) => line.startsWith("160000 "))
    .map((line) => {
      // "160000 <sha> <stage>\t<path>" — path may contain spaces after the tab.
      const tab = line.indexOf("\t")
      return tab >= 0 ? line.slice(tab + 1) : ""
    })
    .filter(Boolean)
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

describe("gitlinkPaths", () => {
  it("reads mode-160000 paths from ls-files -s output shape", () => {
    // Keep the parser in lockstep with git's tab-separated staging format.
    const sample =
      "160000 abc 0\tpackages/rankings/debate-rankings-sync-data\n" +
      "100644 def 0\tREADME.md\n" +
      "160000 ghi 0\tpackages/research/debate-editor-cardmirror\n"
    const paths = sample
      .split("\n")
      .filter((line) => line.startsWith("160000 "))
      .map((line) => line.slice(line.indexOf("\t") + 1))
      .filter(Boolean)
    expect(paths).toEqual([
      "packages/rankings/debate-rankings-sync-data",
      "packages/research/debate-editor-cardmirror",
    ])
  })
})

describe("setup docs and git submodules", () => {
  const paths = submodulePaths(read(join(repoRoot, ".gitmodules")))

  it("finds the rankings data submodule in .gitmodules", () => {
    expect(paths).toContain("packages/rankings/debate-rankings-sync-data")
  })

  it("maps every recorded gitlink to a .gitmodules path (Workers Builds clone)", () => {
    // Pre-reorg leftovers at packages/debate-rankings-sync-data and
    // packages/debate-tournaments-tabroom broke CF recursive submodule update.
    // a15632765 recommitted those gitlinks after they were removed; .gitignore
    // must keep a leftover local checkout from landing in the tree again.
    const links = gitlinkPaths(repoRoot)
    expect(links.length).toBeGreaterThan(0)
    expect(links.sort()).toEqual([...paths].sort())
    for (const link of links) {
      expect(paths, `gitlink ${link} missing from .gitmodules`).toContain(link)
    }
  })

  it("ignores the pre-reorg flat submodule paths", () => {
    const stale = [
      "packages/debate-rankings-sync-data",
      "packages/debate-tournaments-tabroom",
      "packages/debate-editor",
      "packages/debate-round-practice-ai",
      "packages/debate-tournaments",
    ]
    const out = execFileSync("git", ["check-ignore", "--", ...stale], {
      cwd: repoRoot,
      encoding: "utf8",
    })
    expect(out.trim().split("\n").sort()).toEqual([...stale].sort())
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
