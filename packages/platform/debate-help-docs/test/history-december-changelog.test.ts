/**
 * December 2026 on the History Changelog is still in progress. Keep the
 * heading count, the chart bar, and the landed product notes in lockstep so
 * a later trim cannot leave the stale "128 commits" December entry behind.
 */
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vite-plus/test"

const HISTORY = path.join(import.meta.dirname, "../content/docs/features/history.mdx")

describe("history changelog December 2026", () => {
  it("keeps the December heading, chart count, and Feature Guide description", () => {
    const source = readFileSync(HISTORY, "utf8")
    const heading = source.match(/## December 2026 \(so far\) — ([0-9,]+) commits/)
    const chart = source.match(/Dec 2026\s+([0-9,]+)\s+█/)

    expect(source).toContain('description: Product changelog and recent Feature Guide updates')
    expect(source).toContain("# AI Debate Era (MVP, 2026+)")
    expect(source).toContain("# AI Debate Era (MVP, 2026+)")
    expect(heading?.[1]).toBe("1,338")
    expect(chart?.[1]).toBe("1,338")
    expect(source).not.toMatch(/## December 2026 \(so far\) — 128 commits/)
    expect(source).not.toMatch(/Dec 2026\s+128\s/)
  })

  it("records the December product notes a changelog reader would expect", () => {
    const source = readFileSync(HISTORY, "utf8")
    const start = source.indexOf("## December 2026 (so far)")
    const end = source.indexOf("## November 2026")
    const december = source.slice(start, end)

    expect(start).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(start)
    expect(december).toMatch(/Debate schools, Debate teams, Speakers, Debate, Speech/)
    expect(december).toMatch(/circuit's tournament count/)
    expect(december).toMatch(/padded top-row Download/)
    expect(december).toMatch(/Send \/ Receive just under the Tools menu/)
    expect(december).toMatch(/Greatest of All Time 300/)
    expect(december).toMatch(/keeps the FIAT sidebar/)
    expect(december).toMatch(/Delete.*asks first/)
    expect(december).toMatch(/monthly per-format digest/)
  })
})
