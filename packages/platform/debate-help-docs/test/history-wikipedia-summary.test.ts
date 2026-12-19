/**
 * The History Changelog ends the paperless-era years with a short U.S.
 * competitive-debate summary and a Wikipedia pointer. Keep the wiki link and
 * the founding milestones so a later trim does not drop that context.
 */
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vite-plus/test"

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
    expect(source).toContain("## History of U.S Competitive debate")
    expect(source).toMatch(/1925: National Forensic League founded/)
    expect(source).toMatch(/1980: LD becomes an NSDA event/)
    expect(source).toMatch(/2002: Public Forum invented/)
  })
})
