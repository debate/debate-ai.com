import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const client = vi.hoisted(() => ({
  upcoming: vi.fn(),
  invite: vi.fn(),
  field: vi.fn(),
}))

vi.mock("@debate-ai/tournaments/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@debate-ai/tournaments/client")>()
  return {
    ...actual,
    createTournamentsClient: () => client,
  }
})

const FAR_FUTURE_START = "2999-01-01T00:00:00Z"
const FAR_FUTURE_END = "2999-01-03T00:00:00Z"

function tourn(name: string, tournId: number, start = FAR_FUTURE_START, end = FAR_FUTURE_END) {
  return { id: name, tournId, webname: null, name, location: null, state: null, country: null, start, end, eventTypes: "Debate" }
}

function entry(id: number, name: string, school: string) {
  return { id, name, code: null, School: { id, name: school, code: null } }
}

async function load() {
  vi.resetModules()
  return import("../src/round/tournament-field")
}

describe("tournament-field loaders", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    client.upcoming.mockReset()
    client.invite.mockReset()
    client.field.mockReset()
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
  })

  afterEach(() => {
    errorSpy.mockRestore()
  })

  it("fetches the upcoming list once and shares it between callers", async () => {
    client.upcoming.mockResolvedValue([tourn("Yale Invitational", 1)])
    const mod = await load()
    const [a, b] = await Promise.all([mod.loadUpcomingTournaments(), mod.loadUpcomingTournaments()])
    expect(a).toBe(b)
    expect(client.upcoming).toHaveBeenCalledTimes(1)
  })

  it("resolves to an empty list on failure and retries on the next call", async () => {
    client.upcoming.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([tourn("Retry Open", 2)])
    const mod = await load()
    expect(await mod.loadUpcomingTournaments()).toEqual([])
    expect(errorSpy).toHaveBeenCalledWith("Unable to load current tournaments:", expect.any(Error))
    expect((await mod.loadUpcomingTournaments()).map((t) => t.name)).toEqual(["Retry Open"])
    expect(client.upcoming).toHaveBeenCalledTimes(2)
  })

  it("searches current tournament names case-insensitively, de-duplicated and limited", async () => {
    client.upcoming.mockResolvedValue([
      tourn("Harvard Classic", 1, "2999-02-01T00:00:00Z", "2999-02-03T00:00:00Z"),
      tourn("Yale Invitational", 2, "2999-01-01T00:00:00Z", "2999-01-03T00:00:00Z"),
      tourn("Yale Invitational", 3, "2999-01-05T00:00:00Z", "2999-01-07T00:00:00Z"),
      tourn("Old", 4, "2000-01-01T00:00:00Z", "2000-01-03T00:00:00Z"),
    ])
    const mod = await load()
    expect(await mod.searchCurrentTournaments()).toEqual(["Yale Invitational", "Harvard Classic"])
    expect(await mod.searchCurrentTournaments("  YALE ")).toEqual(["Yale Invitational"])
    expect(await mod.searchCurrentTournaments("", 1)).toEqual(["Yale Invitational"])
    expect(await mod.searchCurrentTournaments("nope")).toEqual([])
  })

  it("finds a current tournament by exact trimmed name, ignoring case", async () => {
    client.upcoming.mockResolvedValue([tourn("Yale Invitational", 7)])
    const mod = await load()
    expect((await mod.findCurrentTournament("  yale invitational "))?.tournId).toBe(7)
    expect(await mod.findCurrentTournament("Yale")).toBeNull()
    expect(await mod.findCurrentTournament("   ")).toBeNull()
  })

  it("loads a field from the format's events, varsity first, and caches it", async () => {
    client.invite.mockResolvedValue({
      Events: [
        { id: 1, abbr: "NLD", name: "Novice LD", type: "debate", fee: null },
        { id: 2, abbr: "VLD", name: "Varsity LD", type: "debate", fee: null },
        { id: 3, abbr: "PF", name: "Public Forum", type: "debate", fee: null },
      ],
    })
    client.field.mockImplementation(async (_id: number, abbr: string) => ({
      Entries: abbr === "VLD" ? [entry(1, "A", "Harker"), entry(2, "B", "Lowell")] : [entry(3, "C", "harker")],
    }))
    const mod = await load()
    const field = await mod.loadTournamentField(9, "lincolnDouglas")
    expect(client.field.mock.calls.map((c) => c[1])).toEqual(["VLD", "NLD"])
    expect(field.schools).toEqual(["Harker", "Lowell"])
    expect(field.entries.map((e) => e.id)).toEqual([1, 2, 3])
    expect(await mod.loadTournamentField(9, "lincolnDouglas")).toBe(field)
    expect(client.invite).toHaveBeenCalledTimes(1)
  })

  it("caps the events read per format at three", async () => {
    client.invite.mockResolvedValue({
      Events: ["VLD", "JVLD", "NLD", "MSLD"].map((abbr, i) => ({ id: i, abbr, name: abbr, type: "debate", fee: null })),
    })
    client.field.mockResolvedValue({ Entries: [] })
    const mod = await load()
    await mod.loadTournamentField(1, "lincolnDouglas")
    expect(client.field).toHaveBeenCalledTimes(3)
  })

  it("skips events whose field fails to load and keeps the others", async () => {
    client.invite.mockResolvedValue({
      Events: [
        { id: 1, abbr: "VLD", name: "Varsity LD", type: "debate", fee: null },
        { id: 2, abbr: "JVLD", name: "JV LD", type: "debate", fee: null },
      ],
    })
    client.field.mockImplementation(async (_id: number, abbr: string) => {
      if (abbr === "VLD") throw new Error("not published")
      return { Entries: [entry(5, "X", "Lowell")] }
    })
    const mod = await load()
    const field = await mod.loadTournamentField(2, "lincolnDouglas")
    expect(field.schools).toEqual(["Lowell"])
  })

  it("returns an empty field without caching it when the invite fails", async () => {
    client.invite.mockRejectedValueOnce(new Error("500")).mockResolvedValueOnce({
      Events: [{ id: 1, abbr: "PF", name: "Public Forum", type: "debate", fee: null }],
    })
    client.field.mockResolvedValue({ Entries: [entry(1, "Z", "Lowell")] })
    const mod = await load()
    expect(await mod.loadTournamentField(3, "publicForum")).toEqual({ schools: [], entries: [] })
    expect(errorSpy).toHaveBeenCalledWith("Unable to load tournament field:", expect.any(Error))
    expect((await mod.loadTournamentField(3, "publicForum")).schools).toEqual(["Lowell"])
  })

  it("handles an invite without events and entries missing from a field", async () => {
    client.invite.mockResolvedValue({})
    const mod = await load()
    expect(await mod.loadTournamentField(4, "policy")).toEqual({ schools: [], entries: [] })
    expect(client.field).not.toHaveBeenCalled()
  })

  it("loads the field for a tournament named by the user, or an empty one", async () => {
    client.upcoming.mockResolvedValue([tourn("Yale Invitational", 11)])
    client.invite.mockResolvedValue({
      Events: [{ id: 1, abbr: "PF", name: "Public Forum", type: "debate", fee: null }],
    })
    client.field.mockResolvedValue({ Entries: [entry(1, "Z", "Lowell")] })
    const mod = await load()
    expect((await mod.loadFieldForTournamentName("yale invitational", "publicForum")).schools).toEqual(["Lowell"])
    expect(client.invite).toHaveBeenCalledWith(11)
    expect(await mod.loadFieldForTournamentName("Unknown Open", "publicForum")).toEqual({ schools: [], entries: [] })
  })
})
