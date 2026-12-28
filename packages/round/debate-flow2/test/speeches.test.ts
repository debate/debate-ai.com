import { describe, expect, it } from "vitest"
import { coachingFor, sheetColumns, sheetForSpeech, speakingOrder } from "../src/lib/speeches"

describe("speakingOrder", () => {
  it("runs the 11 PF speeches with the first speaker leading each pair", () => {
    const order = speakingOrder("con")
    expect(order.map((s) => s.id)).toEqual([
      "con-constructive",
      "pro-constructive",
      "crossfire-1",
      "con-rebuttal",
      "pro-rebuttal",
      "crossfire-2",
      "con-summary",
      "pro-summary",
      "grand-crossfire",
      "con-final",
      "pro-final",
    ])
    expect(order.map((s) => s.minutes)).toEqual([4, 4, 3, 4, 4, 3, 3, 3, 3, 2, 2])
  })
})

describe("sheetColumns", () => {
  it("puts a team's case, the other rebuttal, then summaries and finals in speaking order", () => {
    expect(sheetColumns("pro", "pro").map((s) => s.id)).toEqual([
      "pro-constructive",
      "con-rebuttal",
      "pro-summary",
      "con-summary",
      "pro-final",
      "con-final",
    ])
    expect(sheetColumns("pro", "con").map((s) => s.id)).toEqual([
      "pro-constructive",
      "con-rebuttal",
      "con-summary",
      "pro-summary",
      "con-final",
      "pro-final",
    ])
  })
})

describe("sheetForSpeech", () => {
  it("sends each speech to the sheet a judge writes on", () => {
    const order = speakingOrder("pro")
    const byId = (id: string) => order.find((s) => s.id === id)!
    expect(sheetForSpeech(byId("pro-constructive"))).toBe("pro")
    expect(sheetForSpeech(byId("pro-rebuttal"))).toBe("con")
    expect(sheetForSpeech(byId("con-summary"))).toBe("both")
    expect(sheetForSpeech(byId("crossfire-1"))).toBeNull()
  })
})

describe("coachingFor", () => {
  it("names the team and its sheet", () => {
    const tips = coachingFor(speakingOrder("pro")[0]!)
    expect(tips.listen).toContain("Pro sheet")
    expect(coachingFor(speakingOrder("pro")[2]!).intro).toMatch(/don't need to flow/)
  })
})
