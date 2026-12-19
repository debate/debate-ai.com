import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  buildParticipant,
  collegeResultsFetcher,
  fetchCollegeParticipants,
  seasonEndYear,
  type CollegeResultsDebater,
} from "../../src/sync/college-participants"

const debater: CollegeResultsDebater = { debater_code: "GK", first_name: "Grace", last_name: "Kessler" }

afterEach(() => {
  vi.useRealTimers()
})

describe("buildParticipant edge cases", () => {
  it("leaves the school empty when no season names one and ignores seasons it cannot date", () => {
    expect(buildParticipant(debater, [{ season: "2021-2022", school: "  " }, { season: "bad", school: "Emory" }, { season: "2022-2023" }] as never)).toEqual({
      code: "GK",
      name: "Grace Kessler",
      school: "",
      firstYear: 2022,
      lastYear: 2023,
    })
  })

  it("uses the latest season that names a school, and the last part of a joint squad", () => {
    expect(
      buildParticipant(debater, [
        { season: "2022-2023", school: "FigBow\\Emory" },
        { season: "2023-2024", school: " " },
        { season: "2020-2021", school: "Harvard" },
      ])?.school,
    ).toBe("Emory")
  })

  it("rejects an unusable name and seasons that are all undatable", () => {
    expect(buildParticipant({ debater_code: "X", first_name: "?", last_name: "Y" }, [{ season: "2020-2021", school: "A" }])).toBeNull()
    expect(buildParticipant(debater, [{ season: "n/a", school: "A" }])).toBeNull()
    expect(seasonEndYear("2020-2021")).toBe(2021)
  })
})

describe("collegeResultsFetcher", () => {
  it("returns parsed JSON from the backend with an accept header", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify([{ ok: true }]))) as unknown as typeof fetch
    expect(await collegeResultsFetcher(fetcher)<{ ok: boolean }[]>("/debaters?q=")).toEqual([{ ok: true }])
    const [url, init] = vi.mocked(fetcher).mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/debaters\?q=$/)
    expect(init.headers).toEqual({ accept: "application/json" })
  })

  it("retries with growing pauses and succeeds", async () => {
    vi.useFakeTimers()
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response("x", { status: 503 }))
      .mockRejectedValueOnce(new Error("reset"))
      .mockResolvedValue(new Response(JSON.stringify({ value: 1 })))
    const pending = collegeResultsFetcher(fetcher as unknown as typeof fetch)<{ value: number }>("/x")
    await vi.advanceTimersByTimeAsync(499)
    expect(fetcher).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetcher).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1000)
    expect(await pending).toEqual({ value: 1 })
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it("throws the last error once the retries run out", async () => {
    vi.useFakeTimers()
    const fetcher = vi.fn(async () => new Response("down", { status: 500 })) as unknown as typeof fetch
    const failed = expect(collegeResultsFetcher(fetcher, 1)("/x")).rejects.toThrow("College Debate Results /x: HTTP 500")
    await vi.runAllTimersAsync()
    await failed
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})

describe("fetchCollegeParticipants edge cases", () => {
  it("skips debaters whose seasons give no participant and sorts ties on name by code", async () => {
    const listed = [
      { debater_code: "B2", first_name: "Sam", last_name: "Lee" },
      { debater_code: "A1", first_name: "Sam", last_name: "Lee" },
      { debater_code: "NONE", first_name: "Nia", last_name: "Rowe" },
      { debater_code: "BAD", first_name: "?", last_name: "Rowe" },
    ]
    const getJson = vi.fn(async (path: string) => {
      if (path === "/debaters?q=") return listed
      if (path.includes("NONE")) return []
      return [{ season: "2022-2023", school: "Emory" }]
    }) as never
    const result = await fetchCollegeParticipants(getJson, () => true, 2)
    expect(result.listed).toBe(4)
    expect(result.candidates).toBe(3)
    expect(result.participants.map((p) => p.code)).toEqual(["A1", "B2"])
  })

  it("makes no season requests when nobody is wanted", async () => {
    const getJson = vi.fn(async () => [{ debater_code: "A", first_name: "Al", last_name: "Bo" }]) as never
    expect(await fetchCollegeParticipants(getJson, () => false)).toEqual({ participants: [], listed: 1, candidates: 0 })
    expect(getJson).toHaveBeenCalledTimes(1)
  })
})
