import { describe, expect, it } from "vite-plus/test"
import { countSentences, sentenceStarts } from "../lib/sentences"

const A = "Playing games is important for the development of children."
const B = "Adults need to play games just as much as children do."

describe("sentenceStarts", () => {
  it("finds where each sentence begins in the original text", () => {
    const text = `  ${A}   ${B}`
    const starts = sentenceStarts(text)
    expect(starts).toHaveLength(2)
    expect(text.slice(starts[0])).toMatch(/^Playing/)
    expect(text.slice(starts[1])).toMatch(/^Adults/)
  })

  it("is empty for text with no words", () => {
    expect(sentenceStarts("")).toEqual([])
    expect(sentenceStarts("  — … ")).toEqual([])
  })

  it("starts at the first character of a single sentence", () => {
    expect(sentenceStarts("   Just one sentence here, no more.")).toEqual([3])
  })

  it("keeps abbreviations inside their sentence", () => {
    expect(countSentences("Dr. Smith went to the U.S. He met Mr. Jones there.")).toBeLessThanOrEqual(2)
  })

  it("splits a very long run of words into several sentences", () => {
    const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(" ") + "."
    expect(countSentences(long)).toBeGreaterThan(1)
    const starts = sentenceStarts(long)
    expect(starts[0]).toBe(0)
    expect([...starts].sort((x, y) => x - y)).toEqual(starts)
  })

  it("counts sentences", () => {
    expect(countSentences(`${A} ${B}`)).toBe(2)
    expect(countSentences("")).toBe(0)
  })
})
