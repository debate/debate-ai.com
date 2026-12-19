import { describe, expect, it } from "vite-plus/test"
import { TOURNAMENT_LOGO_MAP, getTournamentLogo } from "../../src/lib/tournamentLogos"

describe("getTournamentLogo", () => {
  it("returns null without a name", () => {
    expect(getTournamentLogo(undefined)).toBeNull()
    expect(getTournamentLogo(null)).toBeNull()
    expect(getTournamentLogo("")).toBeNull()
  })

  it("matches after stripping years, counts and event words", () => {
    expect(getTournamentLogo("Harvard Invitational 2026")).toBe(TOURNAMENT_LOGO_MAP.harvard)
    expect(getTournamentLogo("Emory Classic (2)")).toBe(TOURNAMENT_LOGO_MAP.emory)
    expect(getTournamentLogo("Wake Forest Open")).toBe(TOURNAMENT_LOGO_MAP["wake-forest"])
    expect(getTournamentLogo("Émory Open")).toBe(TOURNAMENT_LOGO_MAP.emory)
  })

  it("falls back to the whole name and then to null", () => {
    expect(getTournamentLogo("Glenbrooks")).toBe(TOURNAMENT_LOGO_MAP.glenbrooks)
    expect(getTournamentLogo("Open")).toBeNull()
    expect(getTournamentLogo("Unknown Meet")).toBeNull()
  })
})
