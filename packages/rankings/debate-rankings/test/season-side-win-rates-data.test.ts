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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  clearSeasonSideWinRatesCache,
  loadSeasonSideWinRatesFile,
  loadSeasonSideWinRatesForDataset,
  SEASON_SIDE_WIN_RATES_PATH,
} from "../src/season-side-win-rates-data"
import { readSeasonSideWinRatesFile } from "../src/season-side-win-rates-data.node"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const CLIENT_SRC = join(ROOT, "src/season-side-win-rates-data.ts")
const NODE_SRC = join(ROOT, "src/season-side-win-rates-data.node.ts")
const COLLEGE_2026 = join(ROOT, "data/season-side-win-rates/college/2026.json")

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
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        expect(url).toContain(SEASON_SIDE_WIN_RATES_PATH)
        if (url.includes("format=college") && url.includes("season=2026")) {
          return Response.json({ source: "database", file: JSON.parse(readFileSync(COLLEGE_2026, "utf8")) })
        }
        return Response.json({ source: "database", file: null })
      }),
    )
  })

  afterEach(() => {
    clearSeasonSideWinRatesCache()
    vi.unstubAllGlobals()
  })

  it("client source has no Node builtins (static or dynamic)", () => {
    const source = readFileSync(CLIENT_SRC, "utf8")
    for (const token of FORBIDDEN) {
      expect(source, `client loader must not contain ${JSON.stringify(token)}`).not.toContain(token)
    }
    expect(source).not.toMatch(/import\s*\(\s*["']node:/)
    expect(source).not.toContain("import.meta.glob")
  })

  it("Vite browser bundle of the client loader has no fileURLToPath / node:url", async () => {
    const result = await build({
      configFile: false,
      root: ROOT,
      logLevel: "silent",
      build: {
        write: false,
        lib: {
          entry: CLIENT_SRC,
          formats: ["es"],
          fileName: () => "season-side-win-rates-data.js",
        },
        rollupOptions: {
          external: (id) => id.startsWith("react") || id.includes("node_modules"),
        },
      },
      resolve: { conditions: ["browser", "module", "import", "default"] },
    })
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
    expect(code).not.toContain("season-side-win-rates-data.node")
  }, 60_000)

  it("loads the synced college 2026 file via the rankings API", async () => {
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
