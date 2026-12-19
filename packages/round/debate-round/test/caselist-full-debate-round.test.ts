import { describe, expect, it, vi } from "vite-plus/test"
import {
  buildCaselistFullDebateRound,
  buildFullDebateFiatHref,
  fullDebateLocalSlug,
  fullDebateSpeechDocsMissingMessage,
  loadCaselistFullDebateSpeechDocs,
  parseFullDebateOpenParams,
  speechSlotsForStyle,
} from "../src/round/caselist-full-debate-round"

const BASE = {
  affDoc: 12,
  negDoc: 34,
  debateStyle: "policy" as const,
  title: "Walter Payton BeRo vs Westwood GoLe",
  tournament: "Glenbrooks",
  round: "1",
  affSchool: "Walter Payton",
  affTeam: "BeRo",
  negSchool: "Westwood",
  negTeam: "GoLe",
  debateKey: "debate-hspolicy26-1-2",
}

describe("buildFullDebateFiatHref / parseFullDebateOpenParams", () => {
  it("builds a /debate query that round-trips through the parser", () => {
    const href = buildFullDebateFiatHref({
      affDoc: 12,
      negDoc: 34,
      format: "policy",
      title: BASE.title,
      tournament: "Glenbrooks",
      round: "1",
      affSchool: "Walter Payton",
      affTeam: "BeRo",
      negSchool: "Westwood",
      negTeam: "GoLe",
      debateKey: BASE.debateKey,
    })
    expect(href).toMatch(/^\/debate\?/)
    const params = parseFullDebateOpenParams(new URL(href!, "https://debate-ai.com").searchParams)
    expect(params).toMatchObject({
      affDoc: 12,
      negDoc: 34,
      debateStyle: "policy",
      title: BASE.title,
      debateKey: BASE.debateKey,
      affSchool: "Walter Payton",
      negSchool: "Westwood",
    })
  })

  it("maps newsfeed format ids to FIAT style keys", () => {
    expect(buildFullDebateFiatHref({ ...BASE, format: "college", affDoc: 1, negDoc: 2 })).toContain(
      "style=collegePolicy",
    )
    expect(buildFullDebateFiatHref({ ...BASE, format: "pf", affDoc: 1, negDoc: 2 })).toContain(
      "style=publicForum",
    )
    expect(buildFullDebateFiatHref({ ...BASE, format: "ld", affDoc: 1, negDoc: 2 })).toContain(
      "style=lincolnDouglas",
    )
  })

  it("rejects incomplete params", () => {
    expect(parseFullDebateOpenParams(new URLSearchParams("affDoc=1"))).toBeNull()
    expect(buildFullDebateFiatHref({ ...BASE, affDoc: 0, format: "policy" })).toBeNull()
  })
})

describe("loadCaselistFullDebateSpeechDocs", () => {
  it("fetches Aff and Neg HTML by id and maps block titles into slots", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      const id = Number(new URL(url, "https://x").searchParams.get("id"))
      const html =
        id === 12
          ? "<h1>1AC</h1><p>Case</p><h2>2AC</h2><p>Block</p>"
          : "<h1>1NC</h1><p>Off</p>"
      return {
        ok: true,
        status: 200,
        json: async () => ({ document: { html } }),
      } as Response
    })
    const { docs, missing } = await loadCaselistFullDebateSpeechDocs(BASE, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(missing).toEqual([])
    expect(fetchImpl).toHaveBeenCalledWith("/api/caselist-documents?id=12")
    expect(fetchImpl).toHaveBeenCalledWith("/api/caselist-documents?id=34")
    expect(docs["1AC"]).toContain("Case")
    expect(docs["2AC"]).toContain("Block")
    expect(docs["1NC"]).toContain("Off")
  })

  it("reports a side that fails to load", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes("id=34")) return { ok: false, status: 404, json: async () => ({}) } as Response
      return {
        ok: true,
        status: 200,
        json: async () => ({ document: { html: "<h1>1AC</h1><p>x</p>" } }),
      } as Response
    })
    const { docs, missing } = await loadCaselistFullDebateSpeechDocs(BASE, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(missing).toEqual(["neg"])
    expect(docs["1AC"]).toContain("x")
    expect(fullDebateSpeechDocsMissingMessage(BASE.title, missing)).toMatch(/Neg/)
  })
})

describe("buildCaselistFullDebateRound", () => {
  it("builds a flow whose speechDocs hold the mapped slots", () => {
    const { flow, round } = buildCaselistFullDebateRound(
      BASE,
      { "1AC": "<p>a</p>", "1NC": "<p>n</p>" },
      0,
      99,
    )
    expect(flow.id).toBe(99)
    expect(flow.speechDocs).toEqual({ "1AC": "<p>a</p>", "1NC": "<p>n</p>" })
    expect(flow.columns).toEqual([...speechSlotsForStyle("policy")])
    expect(round.slug).toBe(fullDebateLocalSlug(BASE.debateKey))
    expect(round.title).toBe(BASE.title)
    expect(round.flowIds).toEqual([99])
  })
})
