import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../helpers/cli"

const mocks = vi.hoisted(() => ({
  readFileSync: vi.fn<(path: string | URL, enc?: string) => string>(),
  writeFileSync: vi.fn<(path: string | URL, data: string) => void>(),
  fetchSeason: vi.fn(),
}))
vi.mock("node:fs", () => ({ readFileSync: mocks.readFileSync, writeFileSync: mocks.writeFileSync }))
vi.mock("../../src/sync/parli-tabroom-rounds", () => ({ fetchParliRoundsSeason: mocks.fetchSeason }))

const CLI = "../../src/sync/parli-tabroom-rounds-cli.ts"

const season = (name: string, pairings: number) => ({
  season: name,
  tournaments: [{ events: [{ rounds: [{ pairings: Array(pairings).fill({}) }, { pairings: [] }] }] }],
})

beforeEach(() => {
  mocks.readFileSync.mockReset()
  mocks.writeFileSync.mockReset()
  mocks.fetchSeason.mockReset()
  vi.stubEnv("TABROOM_API_KEY", "")
  mocks.readFileSync.mockImplementation(() => {
    throw new Error("ENOENT")
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe("parli-tabroom-rounds-cli", () => {
  it("fails and keeps the old file when no pairings are found", async () => {
    mocks.fetchSeason.mockResolvedValue(season("2025-26", 0))
    const run = await runCli(CLI)
    expect(run.logs[0]).toBe("no TABROOM_API_KEY: public pairings only (no round winners)")
    expect(run.errors).toEqual(["no pairings found; keeping the existing file"])
    expect(run.exitCode).toBe(1)
    expect(mocks.writeFileSync).not.toHaveBeenCalled()
  })

  it("writes the new season ahead of older ones, passing options through", async () => {
    vi.stubEnv("TABROOM_API_KEY", "tok")
    mocks.readFileSync.mockReturnValue(JSON.stringify({ "2023-24": { season: "2023-24" }, "2024-25": { season: "2024-25" } }))
    mocks.fetchSeason.mockImplementation(async (opts: { log: (l: string) => void }) => {
      opts.log("calendar read")
      return season("2025-26", 7)
    })

    const run = await runCli(CLI, ["--tourn", "41226", "--tourn", "38795", "--delay", "10"])

    expect(mocks.fetchSeason).toHaveBeenCalledWith({
      cookie: "TabroomToken=tok",
      delayMs: 10,
      only: ["41226", "38795"],
      log: expect.any(Function),
    })
    expect(run.logs.slice(0, 2)).toEqual(["TABROOM_API_KEY set: reading ballots too", "calendar read"])
    expect(run.logs[2]).toMatch(/^Wrote 2025-26: 1 tournaments, 7 pairings to .*npdl-tabroom-rounds\.json$/)
    const [target, body] = mocks.writeFileSync.mock.calls[0]!
    expect(String(target)).toMatch(/data\/npdl-tabroom-rounds\.json$/)
    expect(Object.keys(JSON.parse(body))).toEqual(["2025-26", "2024-25", "2023-24"])
    expect(body.endsWith("\n")).toBe(true)
  })

  it("replaces a stored season and defaults the delay and tournament filter", async () => {
    mocks.readFileSync.mockReturnValue(JSON.stringify({ "2025-26": { season: "2025-26", stale: true } }))
    mocks.fetchSeason.mockResolvedValue(season("2025-26", 2))

    await runCli(CLI)

    expect(mocks.fetchSeason).toHaveBeenCalledWith(expect.objectContaining({ cookie: undefined, delayMs: 400, only: undefined }))
    const written = JSON.parse(mocks.writeFileSync.mock.calls[0]![1])
    expect(written["2025-26"].stale).toBeUndefined()
  })
})
