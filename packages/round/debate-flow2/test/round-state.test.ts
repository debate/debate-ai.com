import { describe, expect, it } from "vitest"
import { exampleRound } from "../src/lib/example-round"
import {
  ROUND_STORAGE_KEY,
  addRow,
  decisionSummary,
  findHints,
  flowAsText,
  newRound,
  parseRound,
  removeRow,
  updateCell,
} from "../src/lib/round-state"
import { speakingOrder } from "../src/lib/speeches"

const indexOf = (id: string) => speakingOrder("pro").findIndex((s) => s.id === id)

describe("round edits", () => {
  it("adds, edits and removes rows without touching the other sheet", () => {
    let r = newRound("Resolved: test")
    expect(r.sheets.pro).toHaveLength(2)
    r = addRow(r, "pro")
    const id = r.sheets.pro[2]!.id
    r = updateCell(r, "pro", id, "pro-constructive", { text: "C3 economy" })
    r = updateCell(r, "pro", id, "pro-constructive", { starred: true })
    expect(r.sheets.pro[2]!.cells["pro-constructive"]).toEqual({
      text: "C3 economy",
      dropped: false,
      extended: false,
      starred: true,
    })
    r = removeRow(r, "pro", id)
    expect(r.sheets.pro).toHaveLength(2)
    expect(r.sheets.con).toHaveLength(2)
  })
})

describe("findHints", () => {
  it("waits for the rebuttal before calling an argument unanswered", () => {
    let r = newRound()
    const row = r.sheets.pro[0]!.id
    r = updateCell(r, "pro", row, "pro-constructive", { text: "Jobs" })
    expect(findHints(r)).toEqual([])
    r = { ...r, speechIndex: indexOf("crossfire-2") }
    expect(findHints(r).map((h) => h.kind)).toEqual(["unanswered"])
    r = updateCell(r, "pro", row, "con-rebuttal", { text: "No jobs" })
    expect(findHints(r)).toEqual([])
  })

  it("flags a case argument its own team left out of summary", () => {
    let r = newRound()
    const row = r.sheets.con[0]!.id
    r = updateCell(r, "con", row, "con-constructive", { text: "China" })
    r = updateCell(r, "con", row, "pro-rebuttal", { text: "Chips" })
    r = { ...r, speechIndex: indexOf("grand-crossfire") }
    expect(findHints(r).map((h) => h.kind)).toEqual(["not-extended"])
    r = updateCell(r, "con", row, "con-summary", { extended: true })
    expect(findHints(r)).toEqual([])
  })

  it("reports boxes the judge marked dropped", () => {
    const hints = findHints(exampleRound())
    expect(hints.some((h) => h.kind === "marked-dropped" && h.sheet === "con")).toBe(true)
  })
})

describe("summaries", () => {
  it("writes the decision with teams, reason and starred arguments", () => {
    const text = decisionSummary(exampleRound())
    expect(text).toContain("Pro (Riverside AB) vs Con (Lakeview CD)")
    expect(text).toContain("Decision: Con (Lakeview CD)")
    expect(text).toContain("Arguments that decided it:")
  })

  it("lists the flow with marks for the AI", () => {
    const text = flowAsText(exampleRound())
    expect(text).toContain("== Pro case ==")
    expect(text).toMatch(/\[.*key.*\]/)
    expect(text).toContain("== Judge notes ==")
  })
})

describe("parseRound", () => {
  it("round-trips a saved round", () => {
    const r = exampleRound()
    expect(parseRound(JSON.stringify(r))).toEqual(r)
  })

  it("rejects junk and repairs bad fields", () => {
    expect(ROUND_STORAGE_KEY).toContain("flow2")
    expect(parseRound(null)).toBeNull()
    expect(parseRound("{not json")).toBeNull()
    expect(parseRound(JSON.stringify({ version: 2 }))).toBeNull()
    const repaired = parseRound(JSON.stringify({ version: 1, firstSide: "x", speechIndex: 99, sheets: { pro: [{ cells: { a: { text: 5 } } }] } }))!
    expect(repaired.firstSide).toBe("pro")
    expect(repaired.speechIndex).toBe(10)
    expect(repaired.sheets.pro[0]!.cells.a).toEqual({ text: "", dropped: false, extended: false, starred: false })
    expect(repaired.sheets.pro[0]!.id).toBeTruthy()
    expect(repaired.sheets.con).toEqual([])
  })
})
