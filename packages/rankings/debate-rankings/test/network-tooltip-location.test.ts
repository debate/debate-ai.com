import { describe, expect, it } from "vite-plus/test"
import { formatTooltipLocation } from "../src/leaderboard/network/networkStateColors"

describe("formatTooltipLocation", () => {
  it("joins city and state when both are known", () => {
    expect(formatTooltipLocation({ city: "Atlanta", state: "GA" })).toBe("Atlanta, GA")
  })

  it("keeps whichever part is known", () => {
    expect(formatTooltipLocation({ city: null, state: "TX" })).toBe("TX")
    expect(formatTooltipLocation({ city: "Addison", state: null })).toBe("Addison")
  })

  it("returns null when nothing is known", () => {
    expect(formatTooltipLocation({ city: null, state: null })).toBeNull()
    expect(formatTooltipLocation({ city: "  ", state: null })).toBeNull()
  })
})
