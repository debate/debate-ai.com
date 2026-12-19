/**
 * @fileoverview `round/flow-doc.ts`: a `/debate` flow as Debate Editor HTML
 * for **Open flow as doc** — pocket / hats / blocks, responses labelled by
 * speech and walked depth-first, crossed cells, the round's details, escaping
 * and the file title.
 */

import { describe, expect, it } from "vite-plus/test"
import { FLOW_DOC_TITLE_MAX, escapeHtml, findFlowRound, flowDocHtml, flowDocTitle } from "../src/round/flow-doc"
import type { Box, Flow, Round } from "../src/types/flow"

const box = (content: string, children: Box[] = [], extra: Partial<Box> = {}): Box => ({
  content,
  children,
  index: 0,
  level: 0,
  focus: false,
  ...extra,
})

const flowOf = (children: Box[], extra: Partial<Flow> = {}): Flow => ({
  content: "1AC",
  level: 0,
  columns: ["1AC", "1NC", "2AC", "2NR"],
  invert: false,
  focus: false,
  index: 0,
  lastFocus: [0],
  children,
  id: 1,
  ...extra,
})

const round: Round = {
  id: 9,
  tournamentName: "Glenbrooks",
  roundLevel: "Octos",
  debaters: { aff: ["Ana", "Bo"], neg: ["Cy", ""] },
  judges: ["Judge J", " "],
  flowIds: [1],
  timestamp: 0,
  status: "completed",
  winner: "neg",
}

describe("flowDocHtml", () => {
  it("writes the flow name as a pocket, headings as hats and arguments as blocks", () => {
    const html = flowDocHtml(
      flowOf([box("Contention 1", [], { isHeading: true }), box("Warming causes war", [box("No link")])]),
    )
    expect(html).toContain('<h1 class="pmd-pocket">1AC</h1>')
    expect(html).toContain('<h2 class="pmd-hat">Contention 1</h2>')
    expect(html).toContain('<h3 class="pmd-block">Warming causes war</h3>')
    expect(html).toContain("<p><strong>1NC:</strong> No link</p>")
    expect(html).toContain("<p><strong>Speeches:</strong> 1AC · 1NC · 2AC · 2NR</p>")
  })

  it("walks responses depth-first, labelling each by its column", () => {
    const html = flowDocHtml(
      flowOf([box("Arg", [box("Answer A", [box("Extend A")]), box("Answer B")])]),
    )
    const a = html.indexOf("<strong>1NC:</strong> Answer A")
    const ext = html.indexOf("<strong>2AC:</strong> Extend A")
    const b = html.indexOf("<strong>1NC:</strong> Answer B")
    expect(a).toBeGreaterThan(-1)
    expect(ext).toBeGreaterThan(a)
    expect(b).toBeGreaterThan(ext)
  })

  it("labels cells past the last named column by number", () => {
    const html = flowDocHtml(flowOf([box("Arg", [box("Late")])], { columns: ["1AC"] }))
    expect(html).toContain("<strong>Column 2:</strong> Late")
  })

  it("skips blank cells but keeps what was flowed beside them", () => {
    const html = flowDocHtml(flowOf([box("  ", [box("", [box("Orphan answer")])])]))
    expect(html).not.toContain('<h3 class="pmd-block"></h3>')
    expect(html).toContain("<strong>2AC:</strong> Orphan answer")
  })

  it("keeps crossed-out text struck through", () => {
    const html = flowDocHtml(flowOf([box("Arg", [box("Dropped", [], { crossed: true })], { crossed: true })]))
    expect(html).toContain("<strong>1NC:</strong> <s>Dropped</s>")
    expect(html).toContain("Crossed out on the flow.")
  })

  it("says so when nothing has been flowed", () => {
    const html = flowDocHtml(flowOf([box("", [box("  ")])]))
    expect(html).toContain("(Nothing has been flowed yet.)")
    expect(html).not.toContain("pmd-block")
  })

  it("adds the round's teams, judges and decision, leaving blanks out", () => {
    const html = flowDocHtml(flowOf([box("Arg")]), round)
    expect(html).toContain("<strong>Tournament:</strong> Glenbrooks")
    expect(html).toContain("<strong>Level:</strong> Octos")
    expect(html).toContain("<strong>Aff:</strong> Ana &amp; Bo")
    expect(html).toContain("<strong>Neg:</strong> Cy</p>")
    expect(html).toContain("<strong>Judges:</strong> Judge J</p>")
    expect(html).toContain("<strong>Decision:</strong> Neg")
  })

  it("uses the round's title instead of tournament and level when it has one", () => {
    const html = flowDocHtml(flowOf([box("Arg")]), { ...round, title: "2025 Glenbrooks - Octos - A vs B" })
    expect(html).toContain("<strong>Round:</strong> 2025 Glenbrooks - Octos - A vs B")
    expect(html).not.toContain("<strong>Tournament:</strong>")
  })

  it("escapes every piece of user text", () => {
    const html = flowDocHtml(
      flowOf([box('<img src=x onerror="alert(1)">', [box("a < b & c")])], {
        content: "<script>x</script>",
        columns: ["<b>1AC</b>", "1NC"],
      }),
    )
    expect(html).not.toContain("<script>")
    expect(html).not.toContain("<img")
    expect(html).not.toContain("<b>1AC</b>")
    expect(html).toContain("&lt;script&gt;x&lt;/script&gt;")
    expect(html).toContain("a &lt; b &amp; c")
  })

  it("collapses multi-line cells to one line", () => {
    const html = flowDocHtml(flowOf([box("Line one\n  line two")]))
    expect(html).toContain('<h3 class="pmd-block">Line one line two</h3>')
  })
})

describe("flowDocTitle", () => {
  it("names the file after the flow, plus the round title when known", () => {
    expect(flowDocTitle(flowOf([]))).toBe("1AC flow")
    expect(flowDocTitle(flowOf([]), { ...round, title: "Glenbrooks Octos" })).toBe("1AC — Glenbrooks Octos")
    expect(flowDocTitle(flowOf([], { content: "  " }))).toBe("Untitled flow")
  })

  it("clips long titles", () => {
    const title = flowDocTitle(flowOf([], { content: "x".repeat(300) }))
    expect(title.length).toBeLessThanOrEqual(FLOW_DOC_TITLE_MAX)
    expect(title.endsWith("…")).toBe(true)
  })
})

describe("findFlowRound", () => {
  it("finds the flow's round by id, or nothing", () => {
    expect(findFlowRound({ roundId: 9 }, [round])).toBe(round)
    expect(findFlowRound({ roundId: 8 }, [round])).toBeUndefined()
    expect(findFlowRound({}, [round])).toBeUndefined()
    expect(findFlowRound({ roundId: 9 }, undefined)).toBeUndefined()
  })
})

describe("escapeHtml", () => {
  it("escapes the five HTML-significant characters and tolerates null", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;")
    expect(escapeHtml(null)).toBe("")
  })
})
