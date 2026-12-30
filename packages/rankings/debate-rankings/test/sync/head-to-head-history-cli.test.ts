import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { currentSeasonYear } from "../../src/leaderboard/leaderboardUtils"
import { headToHeadSeasonYears } from "../../src/leaderboard/network/headToHeadSeasons"
import { runCli } from "../helpers/cli"

const h = vi.hoisted(() => {
  const state = {
    files: new Map<string, string>(),
    clientOptions: undefined as Record<string, unknown> | undefined,
    signedIn: false,
    networkRequests: 7,
  }
  return {
    state,
    existsSync: vi.fn<(path: string) => boolean>(),
    mkdirSync: vi.fn(),
    readFileSync: vi.fn<(path: string, enc?: string) => string>(),
    writeFileSync: vi.fn<(path: string, data: string) => void>(),
    execFileSync: vi.fn<(cmd: string, args: string[], opts?: unknown) => string>(),
    extinctionSeasonRanking: vi.fn(),
    extinctionMatcher: vi.fn(),
    npdlMatcher: vi.fn(),
    seasonTournaments: vi.fn(),
    readTournament: vi.fn(),
    buildSeasonFile: vi.fn(),
    upstreamTournamentRead: vi.fn(),
  }
})

vi.mock("node:fs", () => ({
  existsSync: h.existsSync,
  mkdirSync: h.mkdirSync,
  readFileSync: h.readFileSync,
  writeFileSync: h.writeFileSync,
}))
vi.mock("node:child_process", () => ({ execFileSync: h.execFileSync }))
vi.mock("../../src/sync/local-npdl-rankings", () => ({
  readLocalNpdlRankings: () => ({ "2024-25": { teams: [{ rank: 1 }], schools: [] }, "2023-24": { teams: [], schools: [] } }),
}))
vi.mock("../../src/sync/head-to-head-history", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/sync/head-to-head-history")>()
  class FakeClient {
    networkRequests = h.state.networkRequests
    signedIn = h.state.signedIn
    constructor(options: Record<string, unknown>) {
      h.state.clientOptions = options
    }
  }
  return {
    ...actual,
    TabroomClient: FakeClient,
    UPSTREAM_HISTORY: { 2026: { commit: "abcdef0123456789", dirs: { pf: "hspf", ld: "hsld" } } },
    extinctionSeasonRanking: h.extinctionSeasonRanking,
    extinctionMatcher: h.extinctionMatcher,
    npdlMatcher: h.npdlMatcher,
    seasonTournaments: h.seasonTournaments,
    readTournament: h.readTournament,
    buildSeasonFile: h.buildSeasonFile,
    upstreamTournamentRead: h.upstreamTournamentRead,
  }
})

import { TabroomSessionError } from "../../src/sync/head-to-head-history"

const CLI = "../../src/sync/head-to-head-history-cli.ts"
const MATCHER = { teams: [], match: () => null, rankedBy: "test" }

const fileFor = (pairings: number, teams = 2) => ({
  format: "pf",
  season: 2025,
  pairings: Array(pairings).fill([0, 0, 1, 0]),
  teams: Array(teams).fill(["S", "N", 1, 5, ""]),
  tournaments: [["1", "T"]],
  results: "public",
  coverage: { synced: 1, loginRequired: 2, empty: 3, pairingsRead: 9 },
})

const ref = (id: string) => ({ id, name: `Tournament ${id}`, start: null })
const okRead = (id: string, pairings = 3) => ({
  ref: ref(id),
  status: "ok",
  results: "public",
  rounds: [{ label: "R1", elim: false, pairings: Array(pairings).fill({ aff: "a", neg: "b", result: 0 }) }],
})

const written = (suffix: string) => {
  const call = h.writeFileSync.mock.calls.find(([p]) => String(p).endsWith(suffix))
  return call ? call[1] : undefined
}

beforeEach(() => {
  for (const mock of [h.existsSync, h.mkdirSync, h.readFileSync, h.writeFileSync, h.execFileSync, h.extinctionSeasonRanking, h.extinctionMatcher, h.npdlMatcher, h.seasonTournaments, h.readTournament, h.buildSeasonFile, h.upstreamTournamentRead]) {
    mock.mockReset()
  }
  h.state.files.clear()
  h.state.clientOptions = undefined
  h.state.signedIn = false
  h.state.networkRequests = 7
  vi.stubEnv("TABROOM_API_KEY", "")
  h.existsSync.mockImplementation((p) => h.state.files.has(p))
  h.readFileSync.mockImplementation((p) => {
    const text = h.state.files.get(p)
    if (text === undefined) throw new Error(`ENOENT ${p}`)
    return text
  })
  h.extinctionSeasonRanking.mockResolvedValue([{ rank: 1 }])
  h.extinctionMatcher.mockReturnValue(MATCHER)
  h.npdlMatcher.mockReturnValue(MATCHER)
  h.seasonTournaments.mockResolvedValue([])
  h.buildSeasonFile.mockReturnValue(fileFor(5))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe("head-to-head-history-cli", () => {
  it("rejects unknown formats", async () => {
    const run = await runCli(CLI, ["--format", "pf", "--format", "wsdc"])
    expect(run.exitCode).toBe(1)
    expect(run.errors).toEqual(["unknown format(s): wsdc; use pf, ld, policy, college, parli"])
    expect(h.extinctionSeasonRanking).not.toHaveBeenCalled()
  })

  it("defaults to the ten seasons before the current one", async () => {
    h.extinctionSeasonRanking.mockResolvedValue([])
    const run = await runCli(CLI, ["--format", "pf"])
    const expected = headToHeadSeasonYears(currentSeasonYear()).slice(1)
    expect(h.extinctionSeasonRanking.mock.calls.map((c) => c[2])).toEqual(expected)
    expect(run.logs[0]).toBe("no TABROOM_API_KEY: public Tabroom pages only (most past tournaments need a login; prelim results are unknown)")
    expect(run.logs).toContain(`pf ${expected[0]! - 1}-${String(expected[0]! % 100).padStart(2, "0")}: no ranking for the season; skipped`)
    expect(written("index.json")).toBeUndefined()
  })

  it("reads each tournament, logs outcomes, and writes the season file and a sorted index", async () => {
    h.seasonTournaments.mockResolvedValue([ref("1"), ref("2"), ref("3"), ref("4")])
    h.readTournament.mockImplementation(async (_client: unknown, _format: string, r: { id: string }) => {
      if (r.id === "1") return okRead("1", 3)
      if (r.id === "2") return { ref: ref("2"), status: "login", results: "public", rounds: [] }
      if (r.id === "3") throw new Error("socket closed")
      return okRead("4", 0)
    })
    const run = await runCli(CLI, ["--format", "pf", "--season", "2025", "--delay", "0"])

    expect(h.state.clientOptions).toMatchObject({ cookie: undefined, delayMs: 0 })
    expect(run.logs).toContain("pf 2024-25: 4 Tabroom tournaments")
    expect(run.logs).toContain("  + Tournament 1 (1): ok, 3 pairings")
    expect(run.logs).toContain("  - Tournament 2 (2): login")
    expect(run.errors).toEqual([])
    expect(run.logs).toContain("  ! Tournament 3 (3): socket closed")
    expect(run.logs).toContain("  + Tournament 4 (4): ok")
    expect(run.logs).toContain("pf 2024-25: 5 pairings, 2 teams, 1 tournaments (1 read, 2 login-required, 3 empty, 9 pairings read)")
    expect(run.logs.at(-1)).toBe("\n7 network requests\npf 2024-25: 5 pairings, 2 teams, 1 tournaments (1 read, 2 login-required, 3 empty, 9 pairings read)")

    const [, , , reads, meta] = h.buildSeasonFile.mock.calls[0]!
    expect(reads.map((r: { status: string; rounds: unknown[] }) => `${r.status}:${r.rounds.length}`)).toEqual(["ok:1", "login:0", "empty:0", "ok:1"])
    expect(meta).toMatchObject({ sources: ["Tabroom public pairings"], tournamentsListed: 4 })
    expect(new Date(meta.fetchedAt).toISOString()).toBe(meta.fetchedAt)

    const season = JSON.parse(written("pf/2025.json")!)
    expect(season.pairings).toHaveLength(5)
    expect(written("pf/2025.json")!.endsWith("\n")).toBe(true)
    expect(JSON.parse(written("index.json")!)).toEqual({
      pf: { "2025": { pairings: 5, teams: 2, tournaments: 1, results: "public" } },
    })
    expect(h.mkdirSync).toHaveBeenCalled()
  })

  it("limits tournaments, names the signed-in source and merges into an existing index", async () => {
    h.state.signedIn = true
    vi.stubEnv("TABROOM_API_KEY", "key")
    const files = h.state.files
    h.existsSync.mockImplementation((p) => files.has(p) || p.endsWith("data/head-to-head/index.json"))
    h.readFileSync.mockImplementation((p) => {
      if (p.endsWith("data/head-to-head/index.json")) {
        return JSON.stringify({
          pf: { "2020": { pairings: 1, teams: 1, tournaments: 1, results: "ballots" } },
          college: { "2024": { pairings: 2, teams: 2, tournaments: 2, results: "mixed" } },
        })
      }
      throw new Error(`ENOENT ${p}`)
    })
    h.seasonTournaments.mockResolvedValue([ref("1"), ref("2"), ref("3")])
    h.readTournament.mockImplementation(async (_c: unknown, _f: string, r: { id: string }) => okRead(r.id))
    const run = await runCli(CLI, ["--format", "pf", "--season", "2025", "--max-tournaments", "2"])

    expect(h.state.clientOptions).toMatchObject({ cookie: "TabroomToken=key", delayMs: 500 })
    expect(run.logs[0]).toBe("TABROOM_API_KEY set: reading every round's ballots from Tabroom's API")
    expect(h.readTournament).toHaveBeenCalledTimes(2)
    expect(h.buildSeasonFile.mock.calls[0]![4]).toMatchObject({ sources: ["Tabroom API (ballots)"], tournamentsListed: 2 })
    const index = JSON.parse(written("index.json")!)
    expect(Object.keys(index)).toEqual(["college", "pf"])
    expect(Object.keys(index.pf).sort()).toEqual(["2020", "2025"])
  })

  it("keeps the existing season file when the new read finds no pairings", async () => {
    const seasonPath = (p: string) => p.endsWith("data/head-to-head/pf/2025.json")
    h.existsSync.mockImplementation(seasonPath)
    h.readFileSync.mockImplementation((p) => {
      if (seasonPath(p)) return JSON.stringify(fileFor(12))
      throw new Error(`ENOENT ${p}`)
    })
    h.buildSeasonFile.mockReturnValue(fileFor(0))
    const run = await runCli(CLI, ["--format", "pf", "--season", "2025", "--upstream-only"])
    expect(run.logs).toContain("pf 2024-25: no pairings found; keeping the existing file (12 pairings)")
    expect(run.logs.at(-1)).toContain("pf 2024-25: kept existing (12 pairings)")
    expect(written("pf/2025.json")).toBeUndefined()
    expect(h.seasonTournaments).not.toHaveBeenCalled()
  })

  it("writes an empty season when there is nothing to keep", async () => {
    h.buildSeasonFile.mockReturnValue(fileFor(0, 0))
    h.seasonTournaments.mockResolvedValue([ref("1")])
    h.readTournament.mockResolvedValue({ ref: ref("1"), status: "empty", results: "public", rounds: [] })
    const run = await runCli(CLI, ["--format", "pf", "--season", "2025"])
    expect(written("pf/2025.json")).toBeDefined()
    expect(h.buildSeasonFile.mock.calls[0]![4].sources).toEqual([])
    expect(run.logs).toContain("  - Tournament 1 (1): empty")
  })

  it("reads a past season's tournaments from the submodule's git history", async () => {
    h.execFileSync.mockImplementation((_cmd, args) => {
      const sub = args.slice(2)
      if (sub[0] === "cat-file") return ""
      if (sub[0] === "ls-tree") {
        return [
          "tournaments/hspf/asu/entries.csv",
          "tournaments/hspf/asu/Tabroom-1.csv",
          "tournaments/hspf/asu/readme.txt",
          "tournaments/hspf/noentries/Tabroom-2.csv",
          "tournaments/hspf/stray.csv",
          "",
        ].join("\n")
      }
      return `text of ${sub[1]}`
    })
    h.upstreamTournamentRead.mockImplementation((t: { slug: string }, singles: boolean) => ({ ...okRead(t.slug), singles }))
    const run = await runCli(CLI, ["--format", "pf", "--season", "2026", "--upstream-only"])

    expect(h.execFileSync.mock.calls[0]![1]).toEqual(["-C", expect.stringMatching(/debate-rankings-sync-data$/), "cat-file", "-e", "abcdef0123456789^{commit}"])
    expect(h.upstreamTournamentRead).toHaveBeenCalledTimes(1)
    expect(h.upstreamTournamentRead).toHaveBeenCalledWith(
      { slug: "asu", entries: "text of abcdef0123456789:tournaments/hspf/asu/entries.csv", rounds: [{ file: "Tabroom-1.csv", text: "text of abcdef0123456789:tournaments/hspf/asu/Tabroom-1.csv" }] },
      false,
    )
    expect(run.logs).toContain("pf 2025-26: 1 tournaments from the rankings submodule's history")
    expect(h.buildSeasonFile.mock.calls[0]![4]).toMatchObject({ sources: ["debate-rankings Tabroom exports (ballots)"], tournamentsListed: 1 })
  })

  it("reads LD upstream entries as single debaters", async () => {
    h.execFileSync.mockImplementation((_cmd, args) => (args[2] === "ls-tree" ? "tournaments/hsld/glenbrooks/entries.csv" : "csv"))
    h.upstreamTournamentRead.mockImplementation((t: { slug: string }) => okRead(t.slug))
    await runCli(CLI, ["--format", "ld", "--season", "2026", "--upstream-only"])
    expect(h.upstreamTournamentRead).toHaveBeenCalledWith(expect.objectContaining({ slug: "glenbrooks" }), true)
  })

  it("has no upstream history for a format or season the registry lacks", async () => {
    await runCli(CLI, ["--format", "policy", "--season", "2026", "--season", "2025", "--upstream-only"])
    expect(h.execFileSync).not.toHaveBeenCalled()
    expect(h.upstreamTournamentRead).not.toHaveBeenCalled()
  })

  it("warns and moves on when the history commit is not checked out", async () => {
    h.execFileSync.mockImplementation(() => {
      throw new Error("bad object")
    })
    const run = await runCli(CLI, ["--format", "pf", "--season", "2026", "--upstream-only"])
    expect(run.warnings).toEqual([expect.stringMatching(/^ {2}! upstream history abcdef0 is not in .*debate-rankings-sync-data; run git submodule update --init \(full history\)$/)])
    expect(h.upstreamTournamentRead).not.toHaveBeenCalled()
    expect(h.buildSeasonFile.mock.calls[0]![4].sources).toEqual([])
  })

  it("uses the NPDL points table for Parli and skips seasons it does not have", async () => {
    const run = await runCli(CLI, ["--format", "parli", "--season", "2025", "--season", "2024", "--season", "2010", "--upstream-only"])
    expect(h.npdlMatcher).toHaveBeenCalledTimes(1)
    expect(h.npdlMatcher.mock.calls[0]![0]).toEqual([{ rank: 1 }])
    expect(h.extinctionSeasonRanking).not.toHaveBeenCalled()
    expect(run.logs).toContain("parli 2023-24: no ranking for the season; skipped")
    expect(run.logs).toContain("parli 2009-10: no ranking for the season; skipped")
    expect(run.logs.at(-1)).toContain("parli 2024-25: 5 pairings")
  })

  it("records a failed season and carries on", async () => {
    h.extinctionSeasonRanking.mockRejectedValueOnce(new Error("ratings down")).mockResolvedValue([{ rank: 1 }])
    const run = await runCli(CLI, ["--format", "pf", "--season", "2024", "--season", "2025", "--upstream-only"])
    expect(run.errors).toEqual(["pf 2023-24: failed — ratings down"])
    expect(run.exitCode).toBeUndefined()
    expect(run.logs.at(-1)).toContain("pf 2023-24: failed — ratings down")
    expect(written("pf/2025.json")).toBeDefined()
    expect(written("pf/2024.json")).toBeUndefined()
    expect(written("index.json")).toBeDefined()
  })

  it("stops with exit 1 when Tabroom rejects the API key", async () => {
    h.seasonTournaments.mockRejectedValue(new TabroomSessionError("https://api.tabroom.com/v1/x", 401))
    const run = await runCli(CLI, ["--format", "pf", "--season", "2025"])
    expect(run.exitCode).toBe(1)
    expect(run.errors[0]).toMatch(/expired or is wrong/)
    expect(h.writeFileSync).not.toHaveBeenCalled()
  })

  it("lets a session error from one tournament abort the run", async () => {
    h.seasonTournaments.mockResolvedValue([ref("1")])
    h.readTournament.mockRejectedValue(new TabroomSessionError("https://api.tabroom.com/v1/y", 403))
    const run = await runCli(CLI, ["--format", "pf", "--season", "2025"])
    expect(run.exitCode).toBe(1)
    expect(run.errors[0]).toMatch(/Tabroom answered 403/)
  })

  it("caches raw responses on disk keyed by a hash of the request", async () => {
    h.extinctionSeasonRanking.mockResolvedValue([])
    await runCli(CLI, ["--format", "pf", "--season", "2025"])
    const cache = h.state.clientOptions!.cache as {
      get(key: string): Promise<unknown>
      set(key: string, value: unknown): Promise<void>
    }
    const entry = { url: "u", finalUrl: "u", status: 200, body: "b" }

    expect(await cache.get("anon https://x")).toBeNull()
    await cache.set("anon https://x", entry)
    const [path, body] = h.writeFileSync.mock.calls.at(-1)!
    expect(path).toMatch(/\.cache\/h2h-tabroom\/[0-9a-f]{40}\.json$/)
    expect(JSON.parse(body)).toEqual(entry)
    expect(h.mkdirSync).toHaveBeenCalledWith(expect.stringMatching(/\.cache\/h2h-tabroom$/), { recursive: true })

    h.state.files.set(path, body)
    expect(await cache.get("anon https://x")).toEqual(entry)
    expect(await cache.get("auth https://x")).toBeNull()
  })
})
