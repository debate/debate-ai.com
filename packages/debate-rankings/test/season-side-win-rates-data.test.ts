/**
 * @fileoverview The UI loader must stay browser-safe: zero Node builtins in
 * the client module (static or dynamic). Vite still graphs dynamic
 * `import("node:…")` into the webview chunk; empty stubs then throw at init
 * (`… is not a function`) and Debate AI desktop / d.ebate.app crash.
 */

import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "vite"
import { afterEach, describe, expect, it } from "vitest"
import {
  clearSeasonSideWinRatesCache,
  loadSeasonSideWinRatesFile,
  loadSeasonSideWinRatesForDataset,
} from "../src/season-side-win-rates-data"
import { readSeasonSideWinRatesFile } from "../src/season-side-win-rates-data.node"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const CLIENT_SRC = join(ROOT, "src/season-side-win-rates-data.ts")
const NODE_SRC = join(ROOT, "src/season-side-win-rates-data.node.ts")

/** Substrings that must never appear in the browser-facing loader. */
const FORBIDDEN = [
  "fileURLToPath",
  "pathToFileURL",
  "node:url",
  "node:fs",
  "node:path",
  'from "url"',
  "from 'url'",
  'from "fs"',
  "from 'fs'",
  'from "path"',
  "from 'path'",
] as const

describe("season-side-win-rates-data (browser-safe)", () => {
  afterEach(() => clearSeasonSideWinRatesCache())

  it("client source has no Node builtins (static or dynamic)", () => {
    const source = readFileSync(CLIENT_SRC, "utf8")
    for (const token of FORBIDDEN) {
      expect(source, `client loader must not contain ${JSON.stringify(token)}`).not.toContain(token)
    }
    // Dynamic import("node:…") is also forbidden — covered by "node:fs" etc.
    expect(source).not.toMatch(/import\s*\(\s*["']node:/)
  })

  it("Vite browser bundle of the client loader has no fileURLToPath / node:url", async () => {
    const result = await build({
      configFile: false,
      root: ROOT,
      logLevel: "silent",
      build: {
        write: false,
        // Library mode so we only transform this entry, not the whole app.
        lib: {
          entry: CLIENT_SRC,
          formats: ["es"],
          fileName: () => "season-side-win-rates-data.js",
        },
        rollupOptions: {
          // Match the webview: leave React-free, resolve workspace as source.
          external: (id) => id.startsWith("react") || id.includes("node_modules"),
        },
      },
      // Same browser conditions the desktop offline / site client use.
      resolve: { conditions: ["browser", "module", "import", "default"] },
    })
    // `write: false` returns RolldownOutput (or an array of them), not a watcher.
    const outputs = (Array.isArray(result) ? result : [result]).filter(
      (o): o is Extract<typeof o, { output: unknown }> => "output" in o && Array.isArray(o.output),
    )
    const code = outputs
      .flatMap((o) => o.output)
      .filter((chunk): chunk is Extract<(typeof outputs)[number]["output"][number], { type: "chunk" }> => chunk.type === "chunk")
      .map((chunk) => chunk.code)
      .join("\n")
    expect(code.length).toBeGreaterThan(0)
    for (const token of ["fileURLToPath", "node:url", "node:fs", "node:path"] as const) {
      expect(code, `browser bundle must not contain ${token}`).not.toContain(token)
    }
    // Must not import the Node-only sibling either.
    expect(code).not.toContain("season-side-win-rates-data.node")
  }, 60_000)

  it("loads the synced college 2026 file via Vite glob only", async () => {
    const file = await loadSeasonSideWinRatesFile("college", 2026)
    expect(file).not.toBeNull()
    expect(file?.format).toBe("college")
    expect(file?.season).toBe(2026)
    expect(file?.teams.length).toBeGreaterThan(0)

    const forDataset = await loadSeasonSideWinRatesForDataset("cpd", 2026)
    expect(forDataset?.teams.length).toBe(file?.teams.length)
  })

  it("returns null for a season that was never synced", async () => {
    expect(await loadSeasonSideWinRatesFile("college", 1999)).toBeNull()
    expect(await loadSeasonSideWinRatesForDataset("hspf", 2026)).toBeNull()
  })

  it("Node-only sibling still reads college 2026 from disk", () => {
    expect(readFileSync(NODE_SRC, "utf8")).toContain("fileURLToPath")
    const file = readSeasonSideWinRatesFile("college", 2026)
    expect(file?.format).toBe("college")
    expect(file?.teams.length).toBeGreaterThan(0)
  })
})
