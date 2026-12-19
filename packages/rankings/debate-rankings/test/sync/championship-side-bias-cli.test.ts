import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../helpers/cli"

const mocks = vi.hoisted(() => ({
  readFileSync: vi.fn<(path: string | URL, enc?: string) => string>(),
  writeFileSync: vi.fn<(path: string | URL, data: string) => void>(),
  sync: vi.fn(),
}))
vi.mock("node:fs", () => ({ readFileSync: mocks.readFileSync, writeFileSync: mocks.writeFileSync }))
vi.mock("../../src/sync/championship-side-bias-sync", () => ({ syncChampionshipSideBias: mocks.sync }))

const CLI = "../../src/sync/championship-side-bias-cli.ts"
const dataset = { generatedAt: "2026-01-01T00:00:00.000Z", records: [{ format: "pf", year: 2025 }] }

beforeEach(() => {
  mocks.readFileSync.mockReset()
  mocks.writeFileSync.mockReset()
  mocks.sync.mockReset()
  mocks.sync.mockResolvedValue(dataset)
  vi.stubEnv("TABROOM_API_KEY", "")
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("championship-side-bias-cli", () => {
  it("rejects unknown formats before reading anything", async () => {
    vi.stubEnv("TABROOM_API_KEY", "token")
    const run = await runCli(CLI, ["--format", "pf", "--format", "wsdc"])
    expect(run.exitCode).toBe(1)
    expect(run.errors).toEqual(["unknown format(s): wsdc; use pf, ld, policy, college"])
    expect(mocks.sync).not.toHaveBeenCalled()
  })

  it("requires TABROOM_API_KEY", async () => {
    const run = await runCli(CLI)
    expect(run.exitCode).toBe(1)
    expect(run.errors[0]).toMatch(/TABROOM_API_KEY is not set/)
    expect(mocks.sync).not.toHaveBeenCalled()
    expect(mocks.writeFileSync).not.toHaveBeenCalled()
  })

  it("syncs the default formats and year range, merging the stored file", async () => {
    vi.stubEnv("TABROOM_API_KEY", "ab$c")
    mocks.readFileSync.mockReturnValue(JSON.stringify({ generatedAt: null, records: [{ format: "ld", year: 2020 }] }))
    mocks.sync.mockImplementation(async (options: { onProgress: (m: string) => void }) => {
      options.onProgress("pf 2026: 12 rounds")
      return dataset
    })

    const run = await runCli(CLI)

    expect(run.threw).toBeUndefined()
    const options = mocks.sync.mock.calls[0]![0]
    expect(options.formats).toEqual(["pf", "ld", "policy", "college"])
    expect(options.years).toEqual([2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026])
    expect(options.existing.records).toEqual([{ format: "ld", year: 2020 }])
    expect(run.logs).toEqual(["pf 2026: 12 rounds", "wrote 1 season rows"])
    const [target, body] = mocks.writeFileSync.mock.calls[0]!
    expect(String(target)).toMatch(/data\/championship-side-bias\.json$/)
    expect(body).toBe(`${JSON.stringify(dataset, null, 2)}\n`)
  })

  it("sends the Tabroom cookie with every fetch", async () => {
    vi.stubEnv("TABROOM_API_KEY", "ab$c")
    mocks.readFileSync.mockReturnValue(JSON.stringify(dataset))
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"))
    vi.stubGlobal("fetch", fetchMock)

    await runCli(CLI, ["--format", "pf", "--year", "2024", "--year", "2025"])

    const options = mocks.sync.mock.calls[0]![0]
    expect(options.formats).toEqual(["pf"])
    expect(options.years).toEqual([2024, 2025])
    await options.fetcher("https://example.test/x", { headers: { accept: "application/json" } })
    expect(fetchMock).toHaveBeenCalledWith("https://example.test/x", {
      headers: { accept: "application/json", cookie: "TabroomToken=ab%24c" },
    })
    await options.fetcher("https://example.test/y")
    expect(fetchMock).toHaveBeenLastCalledWith("https://example.test/y", { headers: { cookie: "TabroomToken=ab%24c" } })
  })

  it("starts from an empty dataset when the file is unreadable and honors --end-year", async () => {
    vi.stubEnv("TABROOM_API_KEY", "token")
    mocks.readFileSync.mockImplementation(() => {
      throw new Error("ENOENT")
    })

    await runCli(CLI, ["--end-year", "2019"])

    const options = mocks.sync.mock.calls[0]![0]
    expect(options.existing).toEqual({ generatedAt: null, records: [] })
    expect(options.years.at(-1)).toBe(2019)
    expect(options.onProgress).toBeTypeOf("function")
  })
})
