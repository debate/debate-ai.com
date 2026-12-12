/**
 * The History Changelog ends the paperless-era years with a short Wikipedia
 * pointer for common HS debate history. Keep the link and three bullets so
 * the page does not lose that context in a later trim.
 */
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const HISTORY = path.join(import.meta.dirname, "../content/docs/features/history.mdx")
const WIKI =
  "https://en.wikipedia.org/wiki/Competitive_debate_in_the_United_States"

describe("history changelog Wikipedia summary", () => {
  it("links the competitive-debate Wikipedia page below the earliest years", () => {
    const source = readFileSync(HISTORY, "utf8")
    const earliestYears = source.indexOf("## 2008 — Structured online debates")
    const wiki = source.indexOf(WIKI)
    const commitTotals = source.indexOf("# Commit totals")

    expect(earliestYears).toBeGreaterThan(-1)
    expect(wiki).toBeGreaterThan(earliestYears)
    expect(commitTotals).toBeGreaterThan(wiki)
    expect(source).toContain("## Competitive debate in the United States")
    expect(source).toMatch(/\*\*High school debate went national in 1925\*\*/)
    expect(source).toMatch(/\*\*Core HS formats\*\*/)
    expect(source).toMatch(/\*\*Evidence went paperless\*\*/)
  })
})
