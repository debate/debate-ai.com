/**
 * The History Changelog ends the paperless-era years with a short U.S.
 * competitive-debate summary and a Wikipedia pointer. Keep the wiki link and
 * the founding milestones so a later trim does not drop that context.
 * Entries stay newest-first, matching the rest of the changelog.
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
    expect(source).toMatch(/2002: Public Forum Debate was created, originally as "Ted Turner Public Forum\."/)
    expect(source).toMatch(/1980: Lincoln-Douglas Debate became an official NSDA event/)
    expect(source).toMatch(/1947: The first college National Debate Tournament \(NDT\) was held at West Point with 29 colleges/)
    expect(source).toMatch(/1938: NSDA held the first Student Congress events/)
    expect(source).toMatch(/1931: The first National Tournament took place at Ripon College with 49 schools from 17 states/)
    expect(source).toMatch(/1925: Bruno E\. Jacob of Ripon College founded the National Forensic League/)
    expect(source).toMatch(/1892: Harvard and Yale held the first intercollegiate debate on January 14/)
    expect(source).toMatch(/renamed the National Speech & Debate Association in 2014/)
    expect(source).toMatch(/Miami, Oklahoma, won the first title/)
    expect(source).toMatch(
      /2023: Chris Palmer and Ryan Tullis are rewriting Tabroom in a modern language to replace its roughly 20-year-old codebase/,
    )
    expect(source).toMatch(
      /The NSDA takes over Tabroom and keeps Palmer on to manage it\. The web-based system then displaces desktop TRPC as the standard/,
    )
    expect(source).toMatch(
      /Palmer and Jon Bruschke receive an Open Society Foundation grant to add debate tabulation to Tabroom/,
    )
    expect(source).toMatch(
      /Brent Hinkle's Joy of Tournaments calls itself the most widely used tabulation software/,
    )
    expect(source).toMatch(
      /Rich Edwards's Tab Room for PC \(the Mac version was in the 1980s\) replaces paper pairings/,
    )

    const sectionStart = source.indexOf("## History of U.S Competitive debate")
    const section = source.slice(sectionStart, commitTotals)
    const years = [...section.matchAll(/^- (\d{4}):/gm)].map((match) => Number(match[1]))
    expect(years).toEqual([2002, 1980, 1947, 1938, 1931, 1925, 1892])

    const tabroom = source.indexOf("## 2016–2026 - Tabroom")
    const nsdaTabroom = source.indexOf("## 2014 — NSDA takes over Tabroom")
    const grant = source.indexOf("## About 2011 — Open Society Foundation grant")
    const joy = source.indexOf("## 2000s — Joy of Tournaments and TRPC")
    const trpc = source.indexOf("## 1990s — Tab Room for PC")
    expect(tabroom).toBeGreaterThan(-1)
    expect(nsdaTabroom).toBeGreaterThan(tabroom)
    expect(grant).toBeGreaterThan(nsdaTabroom)
    expect(joy).toBeGreaterThan(grant)
    expect(trpc).toBeGreaterThan(joy)
    expect(sectionStart).toBeGreaterThan(trpc)
  })
})
