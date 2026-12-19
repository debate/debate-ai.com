import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../helpers/cli"

const mocks = vi.hoisted(() => ({
  readFileSync: vi.fn<(path: string | URL, enc?: string) => string>(),
  writeFileSync: vi.fn<(path: string | URL, data: string) => void>(),
  fetchSeason: vi.fn(),
}))
vi.mock("node:fs", () => ({ readFileSync: mocks.readFileSync, writeFileSync: mocks.writeFileSync }))
vi.mock("../../src/sync/sync-npdl-rankings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/sync/sync-npdl-rankings")>()),
  fetchNpdlSeason: mocks.fetchSeason,
}))

import { NPDL_SEASONS } from "../../src/sync/sync-npdl-rankings"

const CLI = "../../src/sync/npdl-rankings-cli.ts"
const result = (teams: number, schools: number) => ({ teams: Array(teams).fill({}), schools: Array(schools).fill({}) })

beforeEach(() => {
  mocks.readFileSync.mockReset()
  mocks.writeFileSync.mockReset()
  mocks.fetchSeason.mockReset()
  mocks.readFileSync.mockImplementation(() => {
    throw new Error("ENOENT")
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe("npdl-rankings-cli", () => {
  it("prints usage when no season is chosen", async () => {
    const run = await runCli(CLI)
    expect(run.exitCode).toBe(1)
    expect(run.errors).toHaveLength(1)
    expect(run.errors[0]).toMatch(/^usage: bun run sync-npdl -- --season </)
    expect(mocks.fetchSeason).not.toHaveBeenCalled()
  })

  it("names unknown seasons", async () => {
    const run = await runCli(CLI, ["--season", NPDL_SEASONS[0]!, "--season", "1999-00"])
    expect(run.exitCode).toBe(1)
    expect(run.errors[0]).toBe("unknown season(s): 1999-00")
    expect(run.errors).toHaveLength(2)
    expect(mocks.fetchSeason).not.toHaveBeenCalled()
  })

  it("scrapes one season and writes it ordered with kept seasons", async () => {
    const [newest, older] = NPDL_SEASONS as [string, string]
    mocks.readFileSync.mockReturnValue(JSON.stringify({ [older]: { teams: [], schools: [], kept: true }, "1999-00": { stale: true } }))
    mocks.fetchSeason.mockImplementation(async (_season: string, opts: { log: (l: string) => void }) => {
      opts.log("  scraping")
      return result(3, 2)
    })

    const run = await runCli(CLI, ["--season", newest])

    expect(run.exitCode).toBeUndefined()
    expect(run.logs).toEqual([`[${newest}]`, "  scraping", "  3 teams, 2 schools", expect.stringMatching(/^Wrote 2 season\(s\) to .*npdl-rankings\.json$/)])
    const written = JSON.parse(mocks.writeFileSync.mock.calls[0]![1])
    expect(Object.keys(written)).toEqual([newest, older])
    expect(written[older].kept).toBe(true)
  })

  it("scrapes every season with a pause between, keeping a failed season's old copy and exiting 1", async () => {
    vi.useFakeTimers()
    const [first, second] = NPDL_SEASONS as [string, string]
    mocks.readFileSync.mockReturnValue(JSON.stringify({ [second]: { teams: [], schools: [], old: true } }))
    mocks.fetchSeason.mockImplementation(async (season: string) => {
      if (season === second) throw new Error("page truncated")
      return result(1, 1)
    })

    const pending = runCli(CLI, ["--all-seasons", "--sleep", "50"])
    await vi.advanceTimersByTimeAsync(50 * NPDL_SEASONS.length)
    const run = await pending

    expect(mocks.fetchSeason).toHaveBeenCalledTimes(NPDL_SEASONS.length)
    expect(run.errors).toContain("  ! page truncated")
    expect(run.exitCode).toBe(1)
    const written = JSON.parse(mocks.writeFileSync.mock.calls[0]![1])
    expect(written[second].old).toBe(true)
    expect(written[first].teams).toHaveLength(1)
  })
})
