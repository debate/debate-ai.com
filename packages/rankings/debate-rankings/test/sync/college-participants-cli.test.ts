import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../helpers/cli"

const mocks = vi.hoisted(() => ({
  writeFileSync: vi.fn<(path: string | URL, data: string) => void>(),
  buildHsAllTimeTeams: vi.fn(),
  sameHsDebater: vi.fn<(a: string, b: string) => boolean>(),
  fetchCollegeParticipants: vi.fn(),
  fetcher: vi.fn(),
}))
vi.mock("node:fs", () => ({ writeFileSync: mocks.writeFileSync }))
vi.mock("../../src/leaderboard/profile/hsAllTimeTeams", () => ({
  buildHsAllTimeTeams: mocks.buildHsAllTimeTeams,
  sameHsDebater: mocks.sameHsDebater,
}))
vi.mock("../../src/sync/college-participants", () => ({
  collegeResultsFetcher: () => mocks.fetcher,
  fetchCollegeParticipants: mocks.fetchCollegeParticipants,
}))

const CLI = "../../src/sync/college-participants-cli.ts"

beforeEach(() => {
  for (const mock of [mocks.writeFileSync, mocks.buildHsAllTimeTeams, mocks.sameHsDebater, mocks.fetchCollegeParticipants]) mock.mockReset()
  mocks.buildHsAllTimeTeams.mockImplementation((lookups: { college: (name: string) => unknown }) => {
    expect(lookups.college("Ann One")).toBeNull()
    lookups.college("Ann One")
    lookups.college("Bo Two")
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("college-participants-cli", () => {
  it("looks up each distinct high school name once and writes the matched participants as a JSON array", async () => {
    mocks.sameHsDebater.mockImplementation((hs, college) => hs.split(" ")[0] === college.split(" ")[0])
    mocks.fetchCollegeParticipants.mockImplementation(async (getJson: unknown, wanted: (name: string) => boolean) => {
      expect(getJson).toBe(mocks.fetcher)
      expect(wanted("Ann Uno")).toBe(true)
      expect(wanted("Cy Three")).toBe(false)
      return {
        participants: [
          { code: "A1", name: "Ann One", school: "Emory", firstYear: 2020, lastYear: 2024 },
          { code: "B1", name: "Bo Two", school: "Harvard", firstYear: 2021, lastYear: 2025 },
        ],
        listed: 500,
        candidates: 3,
      }
    })

    const run = await runCli(CLI)

    expect(run.threw).toBeUndefined()
    const [target, body] = mocks.writeFileSync.mock.calls[0]!
    expect(String(target)).toMatch(/data\/college-results-participants\.json$/)
    expect(body).toBe(
      `[\n{"code":"A1","name":"Ann One","school":"Emory","firstYear":2020,"lastYear":2024},\n{"code":"B1","name":"Bo Two","school":"Harvard","firstYear":2021,"lastYear":2025}\n]\n`,
    )
    expect(run.logs).toEqual([expect.stringMatching(/^2 high school names; 500 college debaters listed, 3 name matches, 2 written to .*college-results-participants\.json$/)])
  })

  it("writes an empty list when nothing matches", async () => {
    mocks.fetchCollegeParticipants.mockResolvedValue({ participants: [], listed: 10, candidates: 0 })
    const run = await runCli(CLI)
    expect(mocks.writeFileSync.mock.calls[0]![1]).toBe("[\n\n]\n")
    expect(run.logs[0]).toContain("0 written to")
  })

  it("does not write when the lookup fails", async () => {
    mocks.fetchCollegeParticipants.mockRejectedValue(new Error("HTTP 503"))
    const run = await runCli(CLI)
    expect(run.threw).toEqual(new Error("HTTP 503"))
    expect(mocks.writeFileSync).not.toHaveBeenCalled()
  })
})
