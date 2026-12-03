/**
 * @fileoverview Guards the past-season side-win-rates data loader against
 * reintroducing a top-level `node:url` / `fileURLToPath` import. That pattern
 * evaluates at module init in the debate-webview / Tauri offline bundle, where
 * Vite stubs `node:url` as an empty module → `(0 , u.fileURLToPath) is not a
 * function` and Debate AI desktop fails to start.
 */

import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, describe, expect, it } from "vitest"
import {
  clearSeasonSideWinRatesCache,
  loadSeasonSideWinRatesFile,
  loadSeasonSideWinRatesForDataset,
} from "../src/season-side-win-rates-data"

const SRC = join(dirname(fileURLToPath(import.meta.url)), "../src/season-side-win-rates-data.ts")

describe("season-side-win-rates-data (browser-safe)", () => {
  afterEach(() => clearSeasonSideWinRatesCache())

  it("does not statically import node:url (dynamic import inside readSeasonFile only)", () => {
    const source = readFileSync(SRC, "utf8")
    // Strip block + line comments so docstrings mentioning the bug do not fail the guard.
    const code = source
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
    // Static `import … from "node:url"` pulls fileURLToPath into the webview graph
    // and evaluates at init. `import("node:url")` inside the Bun fallback is OK.
    expect(code).not.toMatch(/^\s*import\s+[\s\S]*?\s+from\s+["']node:url["']/m)
    expect(code).not.toMatch(/^\s*import\s+[\s\S]*?\s+from\s+["']url["']/m)
    expect(code).not.toMatch(/^\s*import\s+[\s\S]*?\s+from\s+["']node:fs["']/m)
    expect(code).not.toMatch(/^\s*import\s+[\s\S]*?\s+from\s+["']node:path["']/m)
  })

  it("loads the synced college 2026 file via Vite glob or Node fallback", async () => {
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
})
