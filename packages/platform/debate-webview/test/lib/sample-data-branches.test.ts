import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  fetchSampleCards,
  pickSampleCards,
  toSampleCard,
  type SampleCard,
} from "../../src/lib/sample-data/sample-cards"
import {
  SAMPLE_FLOW_ID,
  SAMPLE_FLOW_KEY,
  buildCoachingSampleData,
  buildResearchSampleData,
  buildSampleFlow,
  clearWorkspaceSampleData,
  hasWorkspaceSampleData,
  loadWorkspaceSampleData,
  readSampleFlow,
  sampleTopic,
} from "../../src/lib/sample-data/workspace-sample-data"

function card(id: number, side: "aff" | "neg", overrides: Partial<SampleCard> = {}): SampleCard {
  return {
    id,
    tag: `Tag ${id}`,
    cite: `Author ${id}, 2024`,
    citeShort: `Author ${id}`,
    text: "Body",
    wordCount: 10,
    argBlock: `Block ${id} > Sub ${id}`,
    caseArea: "Aff",
    side,
    year: 2025,
    event: "CX",
    school: "",
    ...overrides,
  }
}

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("toSampleCard branches", () => {
  const base = { id: 3, tag: "T", fulltext: "body words here" }

  it("derives each case area", () => {
    expect(toSampleCard({ ...base, pocket: "CP Consult" })?.caseArea).toBe("CP")
    expect(toSampleCard({ ...base, pocket: "Capitalism K" })?.caseArea).toBe("K")
    expect(toSampleCard({ ...base, pocket: "T - Substantial" })?.caseArea).toBe("T")
    expect(toSampleCard({ ...base, pocket: "Plan", side: "aff" })?.caseArea).toBe("Aff")
    expect(toSampleCard({ ...base, pocket: "Plan", side: "neg" })?.caseArea).toBe("Case")
  })

  it("derives sides from the raw text or the id parity", () => {
    expect(toSampleCard({ ...base, side: "Pro" })?.side).toBe("aff")
    expect(toSampleCard({ ...base, side: "Con" })?.side).toBe("neg")
    expect(toSampleCard({ ...base, id: 4 })?.side).toBe("aff")
    expect(toSampleCard({ ...base, id: 5 })?.side).toBe("neg")
  })

  it("truncates long tags and bodies and falls back on blank columns", () => {
    const long = toSampleCard({
      id: 1,
      tag: "x".repeat(250),
      markup: "word ".repeat(600),
      fullcite: "Jones 20, prof",
      textLength: 100000,
    })
    expect(long?.tag.endsWith("…")).toBe(true)
    expect(long?.text.endsWith("…")).toBe(true)
    expect(long?.cite).toBe("Jones 20, prof")
    expect(long?.wordCount).toBe(20000)
    expect(long?.event).toBe("CX")
    expect(long?.year).toBe(0)
    expect(long?.argBlock).toBe("x".repeat(250))
  })

  it("joins pocket, hat and block and keeps given event and year", () => {
    const row = toSampleCard({
      ...base,
      pocket: "DA",
      hat: " Politics ",
      block: " Link ",
      year: 2024,
      event: "LD",
      caselistDisplayName: " Yale ",
      cite: "Doe 1",
    })
    expect(row).toMatchObject({ argBlock: "DA > Politics > Link", year: 2024, event: "LD", school: "Yale" })
  })
})

describe("pickSampleCards branches", () => {
  it("uses the default count and falls back to the other side", () => {
    const picked = pickSampleCards([card(1, "neg"), card(2, "neg"), card(3, "aff")])
    expect(picked.map((c) => c.id)).toEqual([3, 1, 2])
    expect(pickSampleCards([card(1, "aff"), card(2, "aff"), card(3, "aff")], 3)).toHaveLength(3)
    expect(pickSampleCards([])).toEqual([])
  })
})

describe("fetchSampleCards", () => {
  it("returns the cards", async () => {
    const cards = [card(1, "aff")]
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ cards }) })
    await expect(fetchSampleCards(fetchImpl as unknown as typeof fetch)).resolves.toEqual(cards)
    expect(fetchImpl).toHaveBeenCalledWith("/api/search/sample")
  })

  it("throws on HTTP errors and empty corpora", async () => {
    const bad = vi.fn().mockResolvedValue({ ok: false, status: 503 })
    await expect(fetchSampleCards(bad as unknown as typeof fetch)).rejects.toThrow("HTTP 503")
    const empty = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ cards: [] }) })
    await expect(fetchSampleCards(empty as unknown as typeof fetch)).rejects.toThrow("no cards")
    const missing = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    await expect(fetchSampleCards(missing as unknown as typeof fetch)).rejects.toThrow("no cards")
  })

  it("defaults to the global fetch", async () => {
    const cards = [card(1, "aff")]
    vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => ({ cards }) }))
    await expect(fetchSampleCards()).resolves.toEqual(cards)
  })
})

describe("sampleTopic", () => {
  it("labels events and handles empty input", () => {
    expect(sampleTopic([])).toBe("Sample topic")
    expect(sampleTopic([card(1, "aff", { event: "ld" })])).toBe("Lincoln-Douglas 2025 topic")
    expect(sampleTopic([card(1, "aff", { event: "PF", year: 0 })])).toBe("Public Forum topic")
    expect(sampleTopic([card(1, "aff", { event: "Policy Debate" })])).toBe("Policy 2025 topic")
    expect(sampleTopic([card(1, "aff", { event: "Congress" })])).toBe("Congress 2025 topic")
  })
})

describe("research builder branches", () => {
  it("handles cards with and without school and cite", () => {
    const data = buildResearchSampleData(
      [
        card(1, "aff", { school: "Yale", cite: "" }),
        card(2, "neg", { school: "", argBlock: "Block 1 > Sub 1" }),
        card(4, "aff", { school: "" }),
      ],
      0,
    )
    const entries = data.evidenceLibraryEntries as Array<{ tags: string[] }>
    expect(entries[0]?.tags).toContain("Yale")
    expect(entries[1]?.tags).toHaveLength(2)
    const contributions = data.contributions as Array<{ contributorId: string; reviewerEndorsements: unknown[] }>
    expect(contributions[0]?.contributorId).toBe("Yale")
    expect(contributions[1]?.contributorId).toBe("Squad member 2")
    expect(contributions[0]?.reviewerEndorsements).toHaveLength(1)
    expect(contributions[1]?.reviewerEndorsements).toHaveLength(0)
  })
})

describe("coaching builder branches", () => {
  it("falls back to placeholder teams when no card names a school", () => {
    const data = buildCoachingSampleData([card(1, "aff")], 0)
    const profiles = data.opponentTeamProfiles as Array<{ teamId: string }>
    expect(profiles.map((p) => p.teamId)).toEqual(["Opponent A", "Opponent B"])
    expect(data.judgeProfiles).toHaveLength(3)
  })

  it("handles teams whose cards have no aff card and no aff hat", () => {
    const data = buildCoachingSampleData(
      [
        card(1, "neg", { school: "Yale", argBlock: "Only" }),
        card(2, "aff", { school: "Yale", argBlock: "Only" }),
        card(3, "neg", { school: "Rice", argBlock: "Only" }),
      ],
      0,
    )
    const rounds = data.opponentRoundRecords as Array<{ caseName?: string; side: string; teamId: string }>
    const riceAff = rounds.find((r) => r.teamId === "Rice" && r.side === "aff")
    expect(riceAff?.caseName).toBe("Tag 3")
  })
})

describe("sample flow branches", () => {
  it("builds a flow from a single card and from empty input", () => {
    const flow = buildSampleFlow([card(1, "aff", { citeShort: "" })])
    expect(flow.children).toHaveLength(1)
    expect(flow.children[0]?.content).toBe("Tag 1")
    expect(buildSampleFlow([]).children).toEqual([])
  })

  it("chains extensions past a missing answer", () => {
    const cards = [
      card(1, "aff"),
      card(2, "aff"),
      card(3, "neg"),
      card(4, "aff"),
      card(5, "aff"),
      card(6, "aff"),
      card(7, "aff"),
      card(8, "aff"),
    ]
    const flow = buildSampleFlow(cards)
    expect(flow.children.length).toBe(4)
    expect(flow.children[1]?.children).toEqual([])
  })

  it("builds a full 2NC chain", () => {
    const cards = [
      ...Array.from({ length: 8 }, (_, i) => card(i + 1, "aff")),
      ...Array.from({ length: 8 }, (_, i) => card(i + 20, "neg")),
    ]
    const flow = buildSampleFlow(cards)
    expect(flow.children[0]?.children[0]?.children[0]?.children[0]?.level).toBe(4)
  })
})

describe("load, read and clear", () => {
  const cards = [card(1, "aff", { school: "Yale" }), card(2, "neg", { school: "Yale" })]

  it("loads research without touching the flow key", () => {
    expect(loadWorkspaceSampleData("research", cards, 0)).toBeGreaterThan(0)
    expect(localStorage.getItem(SAMPLE_FLOW_KEY)).toBeNull()
    expect(hasWorkspaceSampleData("research")).toBe(true)
    expect(clearWorkspaceSampleData("research")).toBeGreaterThan(0)
    expect(hasWorkspaceSampleData("research")).toBe(false)
  })

  it("loads coaching with the flow and clears it again", () => {
    loadWorkspaceSampleData("coaching", cards)
    expect(readSampleFlow()?.id).toBe(SAMPLE_FLOW_ID)
    expect(hasWorkspaceSampleData("coaching")).toBe(true)
    clearWorkspaceSampleData("coaching")
    expect(readSampleFlow()).toBeNull()
    expect(hasWorkspaceSampleData("coaching")).toBe(false)
  })

  it("ignores malformed and foreign stored flows", () => {
    localStorage.setItem(SAMPLE_FLOW_KEY, "{bad")
    expect(readSampleFlow()).toBeNull()
    localStorage.setItem(SAMPLE_FLOW_KEY, JSON.stringify({ id: 5 }))
    expect(readSampleFlow()).toBeNull()
    localStorage.setItem(SAMPLE_FLOW_KEY, "null")
    expect(readSampleFlow()).toBeNull()
  })

  it("works without localStorage for flow helpers", () => {
    vi.stubGlobal("localStorage", undefined)
    expect(readSampleFlow()).toBeNull()
    expect(() => clearWorkspaceSampleData("coaching")).not.toThrow()
  })
})
