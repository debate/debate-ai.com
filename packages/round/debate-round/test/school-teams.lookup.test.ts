import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const rankings = vi.hoisted(() => ({ loadRankingDataset: vi.fn() }))

vi.mock("@debate-ai/rankings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/rankings")>()),
  loadRankingDataset: rankings.loadRankingDataset,
}))

function ranked(rank: number, school: string, name: string) {
  return {
    rank,
    school,
    name,
    adjustedRating: 0,
    deviation: 0,
    matches: 0,
    rating: 0,
    hash: `${school}-${name}`,
    affWinRate: null,
    negWinRate: null,
    affElimWinRate: null,
    negElimWinRate: null,
  }
}

async function load() {
  vi.resetModules()
  return import("../src/round/school-teams")
}

describe("lookupSchoolTeams", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    rankings.loadRankingDataset.mockReset()
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
  })

  afterEach(() => {
    errorSpy.mockRestore()
  })

  it("returns nothing for styles without rankings or schools too short to search", async () => {
    const mod = await load()
    expect(await mod.lookupSchoolTeams("congress", "Harker")).toEqual([])
    expect(await mod.lookupSchoolTeams("publicForum", "  Ha ")).toEqual([])
    expect(rankings.loadRankingDataset).not.toHaveBeenCalled()
  })

  it("loads the style's dataset once and returns the school's best-ranked teams", async () => {
    rankings.loadRankingDataset.mockResolvedValue({
      entries: [
        ranked(5, "Harker", "Falk & Sabnani"),
        ranked(1, "Harker", "Li & Zhang"),
        ranked(2, "Lowell", "Other & Team"),
      ],
    })
    const mod = await load()
    const teams = await mod.lookupSchoolTeams("publicForum", "Harker (CA)")
    expect(teams.map((t) => t.rank)).toEqual([1, 5])
    expect(rankings.loadRankingDataset).toHaveBeenCalledWith("hspf")
    await mod.lookupSchoolTeams("publicForum", "Lowell")
    expect(rankings.loadRankingDataset).toHaveBeenCalledTimes(1)
  })

  it("returns an empty list on load failure and retries the dataset afterwards", async () => {
    rankings.loadRankingDataset
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ entries: [ranked(1, "Harker", "A & B")] })
    const mod = await load()
    expect(await mod.lookupSchoolTeams("policy", "Harker")).toEqual([])
    expect(errorSpy).toHaveBeenCalledWith("Unable to load rankings for school team lookup:", expect.any(Error))
    expect(await mod.lookupSchoolTeams("policy", "Harker")).toHaveLength(1)
    expect(rankings.loadRankingDataset).toHaveBeenCalledTimes(2)
  })
})
