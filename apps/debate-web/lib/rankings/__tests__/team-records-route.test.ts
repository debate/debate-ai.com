/**
 * GET /api/rankings/team-records: required identity, a successful lookup,
 * and a lookup crash that still answers 200 with empty tournaments.
 */
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

const lookupTeamRecords = vi.fn()

vi.mock("@debate-ai/rankings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/rankings")>()),
  lookupTeamRecords: (...args: unknown[]) => lookupTeamRecords(...args),
}))

vi.mock("@/lib/judge-paradigms/tabroom", () => ({
  tabroomFetch: () => fetch,
}))

const { GET, POST } = await import("@/app/api/rankings/team-records/route")

beforeEach(() => {
  lookupTeamRecords.mockReset()
})

describe("GET /api/rankings/team-records", () => {
  it("rejects a request missing the team identity", async () => {
    const res = await GET(new NextRequest("https://d.ebate.app/api/rankings/team-records?school=Harker"))
    expect(res.status).toBe(400)
  })

  it("returns the lookup payload", async () => {
    lookupTeamRecords.mockResolvedValue({
      school: "Harker",
      team: "Kim & Lee",
      dataset: "hspf",
      sources: [],
      tournaments: [{ name: "Glenbrooks", record: "5-1" }],
    })
    const res = await GET(
      new NextRequest("https://d.ebate.app/api/rankings/team-records?dataset=hspf&school=Harker&team=Kim+%26+Lee"),
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ tournaments: [{ name: "Glenbrooks", record: "5-1" }] })
    expect(lookupTeamRecords).toHaveBeenCalled()
  })

  it("answers 200 with empty tournaments when the lookup throws", async () => {
    lookupTeamRecords.mockRejectedValue(new Error("boom"))
    const res = await GET(
      new NextRequest("https://d.ebate.app/api/rankings/team-records?dataset=cpd&school=Michigan&team=Barrett"),
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ tournaments: [], error: "lookup failed" })
  })

  it("POST asks the lookup with refresh semantics via GET", async () => {
    lookupTeamRecords.mockResolvedValue({
      school: "Michigan",
      team: "Barrett & Song",
      dataset: "cpd",
      sources: [],
      tournaments: [],
    })
    const res = await POST(
      new NextRequest("https://d.ebate.app/api/rankings/team-records?dataset=cpd&school=Michigan&team=Barrett+%26+Song", {
        method: "POST",
      }),
    )
    expect(res.status).toBe(200)
    expect(res.headers.get("Cache-Control")).toBe("no-store")
  })
})
