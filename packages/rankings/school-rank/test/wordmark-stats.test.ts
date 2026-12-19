import { describe, expect, it } from "vite-plus/test"
import { allWordmarkCoverage, wordmarkCoverage } from "../src/wordmark-stats"

describe("wordmarkCoverage", () => {
  it("uses U.S. News for colleges and Niche for high schools", () => {
    expect(wordmarkCoverage("college").ranking).toBe("U.S. News")
    expect(wordmarkCoverage("public-high-school").ranking).toBe("Niche")
    expect(wordmarkCoverage("private-high-school").ranking).toBe("Niche")
  })

  it("keeps counts consistent: share = withWordmark / schools and names has one entry per wordmark", () => {
    for (const d of ["college", "public-high-school", "private-high-school"] as const) {
      const c = wordmarkCoverage(d)
      expect(c.division).toBe(d)
      expect(c.top).toBe(100)
      expect(c.withWordmark).toBeLessThanOrEqual(c.schools)
      expect(c.names).toHaveLength(c.withWordmark)
      expect(c.share).toBeCloseTo(c.schools ? c.withWordmark / c.schools : 0)
      expect(c.share).toBeGreaterThanOrEqual(0)
      expect(c.share).toBeLessThanOrEqual(1)
    }
  })

  it("returns zero coverage, not NaN, when nothing is ranked that high", () => {
    const c = wordmarkCoverage("college", 0)
    expect(c).toMatchObject({ schools: 0, withWordmark: 0, share: 0, names: [] })
  })

  it("is monotonic: a larger top never has fewer schools", () => {
    expect(wordmarkCoverage("college", 10).schools).toBeLessThanOrEqual(wordmarkCoverage("college", 50).schools)
    expect(wordmarkCoverage("college", 50).schools).toBeLessThanOrEqual(wordmarkCoverage("college", 100).schools)
  })

  it("includes tied schools beyond the cutoff count (top 100 has 108 colleges)", () => {
    expect(wordmarkCoverage("college", 100).schools).toBe(108)
  })

  it("treats a negative top as empty", () => {
    expect(wordmarkCoverage("college", -5).schools).toBe(0)
  })
})

describe("allWordmarkCoverage", () => {
  it("returns the three divisions in a stable order", () => {
    expect(allWordmarkCoverage().map((c) => c.division)).toEqual(["college", "public-high-school", "private-high-school"])
  })

  it("passes top through to every division", () => {
    expect(allWordmarkCoverage(5).every((c) => c.top === 5)).toBe(true)
  })
})
