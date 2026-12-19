// @vitest-environment jsdom
/**
 * @fileoverview Pins how the Synergy Slayer "Voice" button splits a passage
 * into read-aloud parts (`packages/platform/debate-help-docs/components/guides/voice-read-parts.ts`):
 * author cites read as Author & year, quotes as Highlighted text, the rest as Tag.
 *
 * Lives here because debate-help-docs is not a Vitest project of its own.
 */
import { describe, expect, it } from "vite-plus/test"
import { citeRanges, voiceParts } from "../../../../packages/platform/debate-help-docs/components/guides/voice-read-parts"
import { readingOutlineTarget, voicePieces } from "../../../../packages/platform/debate-help-docs/components/guides/voice-read-button"
import { collectVoiceBlocks } from "../../../../packages/platform/debate-help-docs/components/guides/voice-read-text"

const cites = (text: string) => citeRanges(text).map(([s, e]) => text.slice(s, e))
const parts = (text: string, rest?: "tag" | "text") => voiceParts(text, rest ? { rest } : {}).map((r) => [r.part, r.text])

describe("citeRanges", () => {
  it("finds author cites in the usual debate and academic shapes", () => {
    expect(cites("Smith 19 says so")).toEqual(["Smith 19"])
    expect(cites("Smith '19 says so")).toEqual(["Smith '19"])
    expect(cites("as shown (Smith, 2019).")).toEqual(["(Smith, 2019)"])
    expect(cites("Smith and Jones 2019a found")).toEqual(["Smith and Jones 2019a"])
    expect(cites("Smith et al. 2019, p. 4 found")).toEqual(["Smith et al. 2019, p. 4"])
    expect(cites("McDonald 08 and O'Neil 2011")).toEqual(["McDonald 08", "O'Neil 2011"])
  })

  it("skips capitalised words before a year that are not authors", () => {
    expect(cites("In 2019 the market fell. By 2030 it recovers.")).toEqual([])
    expect(cites("Since March 2020 cases rose")).toEqual([])
    expect(cites("COVID 19 spread")).toEqual([])
    expect(cites("Section 230 says")).toEqual([])
  })
})

describe("voiceParts", () => {
  it("reads cites as author, quotes as text and the rest as tag", () => {
    expect(parts('Warming is real. Smith 19 writes "the ice is melting fast" so act now.')).toEqual([
      ["tag", "Warming is real."],
      ["author", "Smith 19"],
      ["tag", "writes"],
      ["text", '"the ice is melting fast"'],
      ["tag", "so act now."],
    ])
  })

  it("keeps cites inside quotes as quoted text and drops bare punctuation", () => {
    expect(parts("“Smith 19 was right”.")).toEqual([["text", "“Smith 19 was right”"]])
  })

  it("reads the rest as highlighted text when asked to", () => {
    expect(parts("Smith 19 the ice melts", "text")).toEqual([
      ["author", "Smith 19"],
      ["text", "the ice melts"],
    ])
  })

  it("reads a passage without cites or quotes as one tag run", () => {
    expect(parts("Just a claim.")).toEqual([["tag", "Just a claim."]])
  })
})

describe("voicePieces parts", () => {
  it("gives each piece its part and the index of its first word", () => {
    const root = document.createElement("div")
    root.innerHTML = `<p>Kagan 19 says "deterrence fails" today.</p>`
    const pieces = voicePieces(collectVoiceBlocks(root), (text) => [text])
    expect(pieces.map((p) => [p.part, p.text, p.firstWord])).toEqual([
      ["author", "Kagan 19", 0],
      ["tag", "says", 2],
      ["text", '"deterrence fails"', 3],
      ["tag", "today.", 5],
    ])
  })
})

describe("readingOutlineTarget", () => {
  it("prefers the data-sentence wrapper around the word, else the passage", () => {
    const root = document.createElement("div")
    root.innerHTML = `<p id="p"><span data-sentence="1" id="s1">First sentence here.</span> <span data-sentence="2" id="s2">Second one.</span></p>`
    document.body.appendChild(root)
    const s1 = root.querySelector("#s1")!
    const text = s1.firstChild as Text
    const fallback = root.querySelector("#p")!
    expect(readingOutlineTarget({ start: { node: text } }, fallback).id).toBe("s1")
    expect(readingOutlineTarget(undefined, fallback).id).toBe("p")
    root.remove()
  })
})
