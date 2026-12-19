/**
 * @fileoverview Locks how a school's state prints beside its wordmark: the bare
 * two-letter code right after it ("TX"), never "(TX)" or "- TX", and nothing
 * extra for a school with no state or no wordmark.
 */

import { describe, expect, it } from "vite-plus/test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { SchoolStateCode, splitSchoolState } from "../src/leaderboard/SchoolStateCode"
import { SchoolCell } from "../src/leaderboard/SchoolRankingsTable"
import { HsAllTimeSchoolsList } from "../src/leaderboard/AllTimeRankingsView"

const STATE_SPAN = /<span[^>]*data-school-state[^>]*>([^<]*)<\/span>/g

const stateTexts = (html: string) => [...html.matchAll(STATE_SPAN)].map((m) => m[1])

describe("splitSchoolState", () => {
  it("takes the state from a trailing tag and drops the tag from the name", () => {
    expect(splitSchoolState("Greenhill School (TX)")).toEqual({ name: "Greenhill School", state: "TX" })
  })

  it("leaves a school with no state or tag alone", () => {
    expect(splitSchoolState("Nowhere Academy")).toEqual({ name: "Nowhere Academy", state: null })
  })

  it("renders nothing without a state", () => {
    expect(renderToStaticMarkup(createElement(SchoolStateCode, { state: null }))).toBe("")
  })
})

describe("school state beside the wordmark", () => {
  it("schools table: wordmark then the bare code", () => {
    const html = renderToStaticMarkup(createElement(SchoolCell, { school: "Greenhill School (TX)" }))
    expect(html).toContain("<img")
    expect(stateTexts(html)).toEqual(["TX"])
    expect(html).toMatch(/<img[^>]*\/?>\s*<span[^>]*data-school-state[^>]*>TX<\/span>/)
    expect(html).not.toMatch(/\(TX\)|-\s*TX|–\s*TX/)
  })

  it("schools table: no wordmark prints the name, then the code, without the tag", () => {
    const html = renderToStaticMarkup(createElement(SchoolCell, { school: "Nowhere High School (TX)" }))
    expect(html).not.toContain("<img")
    expect(html).toContain("Nowhere High School")
    expect(stateTexts(html)).toEqual(["TX"])
    expect(html).not.toContain("(TX)")
  })

  it("schools table: no state prints no code and no stray separator", () => {
    const html = renderToStaticMarkup(createElement(SchoolCell, { school: "Nowhere Academy" }))
    expect(stateTexts(html)).toEqual([])
    expect(html).not.toMatch(/\(|\)| - /)
  })

  it("all-time list: wordmark, bare code, then the name", () => {
    const html = renderToStaticMarkup(
      createElement(HsAllTimeSchoolsList, {
        event: "Policy",
        schools: [
          { rank: 1, school: "Greenhill School (TX)", handle: "greenhill", score: 100, titles: 2 },
          { rank: 2, school: "Nowhere High School (TX)", score: 50, titles: 0 },
          { rank: 3, school: "Nowhere Academy", score: 10, titles: 0 },
        ],
      }),
    )
    const [first, second, third] = html.split(/<li[ >]/).slice(1)
    expect(first).toMatch(/<img[^>]*\/?>\s*<span[^>]*data-school-state[^>]*>TX<\/span>\s*<span[^>]*>Greenhill School<\/span>/)
    expect(second).toMatch(/<span[^>]*>Nowhere High School<\/span>\s*<span[^>]*data-school-state[^>]*>TX<\/span>/)
    expect(stateTexts(third)).toEqual([])
    expect(html).not.toContain("(TX)")
  })
})
