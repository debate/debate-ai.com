/**
 * @fileoverview Edge cases of the Markdown export (blank/odd fields, escaping,
 * winner labels) and of the browser client's error and search paths.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import type { DebateVsBotRecord } from "../src/backend"
import {
  debateHistoryCollectionMarkdown,
  debateHistoryFilename,
  debateHistoryMarkdown,
} from "../src/ui/history-export"
import {
  deleteDebateFromHistory,
  findPrepEvidence,
  getDebateFromHistory,
  linkRoundDoc,
  listDebateHistoryPage,
  prepareCase,
  saveRoundDebrief,
  judgeDebate,
  concedeDebate,
  createDebate,
} from "../src/client"

const base = (overrides: Partial<DebateVsBotRecord> = {}): DebateVsBotRecord => ({
  id: "abc123",
  email: "u@example.com",
  botName: "Kant",
  botLevel: "Hard",
  topic: "Tariffs",
  stance: "for",
  history: [],
  phaseTimings: [],
  createdAt: 1_700_000_000,
  ...overrides,
})

const verdict = (winner: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    opening_statement: { user: { score: 5, reason: "" }, bot: { score: 4, reason: "" } },
    verdict: { winner, reason: "", congratulations: "", opponent_analysis: "", ...extra },
  })

describe("debateHistoryMarkdown edge cases", () => {
  it("handles a blank round: no topic, opponent, stance, level or save time", () => {
    const md = debateHistoryMarkdown(
      base({ topic: "", botName: "", botLevel: "", stance: "", createdAt: 0, history: undefined as never }),
    )
    expect(md).toContain("# Untitled round")
    expect(md).toContain("- **Opponent:** Opponent\n")
    expect(md).not.toContain("You argued")
    expect(md).toContain("- **Saved:** Unknown")
    expect(md).toContain("No transcript recorded for this round.")
    expect(md).toContain("- **Result:** In progress")
  })

  it("states the user's side as For when the bot argued Against, and nothing for an odd stance", () => {
    expect(debateHistoryMarkdown(base({ stance: " Against " }))).toContain("- **You argued:** For")
    const odd = debateHistoryMarkdown(base({ stance: "neutral" }))
    expect(odd).toContain("arguing Neutral")
    expect(odd).not.toContain("You argued")
  })

  it("labels the winner as the opponent, a draw, or the judge's own words, and omits it when blank", () => {
    expect(debateHistoryMarkdown(base({ outcome: verdict("Bot") }))).toContain("**Winner:** Kant")
    expect(debateHistoryMarkdown(base({ outcome: verdict("DRAW") }))).toContain("**Winner:** Draw")
    expect(debateHistoryMarkdown(base({ outcome: verdict("Nobody *really*") }))).toContain("**Winner:** Nobody \\*really\\*")
    expect(debateHistoryMarkdown(base({ outcome: verdict("") }))).not.toContain("**Winner:**")
  })

  it("renders only the phases the judge scored, with dashes for a missing side, and skips the total when absent", () => {
    const outcome = JSON.stringify({
      opening_statement: { user: { score: 5, reason: "Good" } },
      closing: { bot: { score: 3, reason: "Weak" } },
      verdict: { winner: "User", reason: "Line one\n# not a heading", opponent_analysis: "" },
    })
    const md = debateHistoryMarkdown(base({ outcome }))
    expect(md).toContain("| Opening statement | 5 | – |")
    expect(md).toContain("| Closing | – | 3 |")
    expect(md).not.toContain("Cross-examination |")
    expect(md).not.toContain("**Total**")
    expect(md).toContain("### Reason for decision\n\nLine one\n\\# not a heading")
    expect(md).not.toContain("### About the opponent")
  })

  it("names the coach persona in the debrief heading unless it is the default", () => {
    const standard = debateHistoryMarkdown(
      base({ debrief: { personaId: "standard", text: "Nice work", savedAt: 1 } }),
    )
    expect(standard).toContain("## Coach debrief\n\nNice work")
    const named = debateHistoryMarkdown(
      base({ debrief: { personaId: "socratic", text: "# Think", savedAt: 1 } }),
    )
    expect(named).toMatch(/## Coach debrief \(.+ coach\)\n\n\\# Think/)
  })

  it("lists the chosen arguments with kinds and summaries, and shows (none) for an empty side", () => {
    const md = debateHistoryMarkdown(
      base({
        botName: "Ka_nt",
        plan: {
          evidence: "with",
          affPlan: "Raise *tariffs*",
          userArguments: [{ id: "a", title: "Spending DA", kind: "disadvantage", summary: "It costs" }, { id: "b", title: "Bare" }],
          botArguments: [],
        } as never,
      }),
    )
    expect(md).toContain("**Plan:** Raise \\*tariffs\\*")
    expect(md).toContain("- **Spending DA** (disadvantage) — It costs")
    expect(md).toContain("- **Bare**\n")
    expect(md).toContain("### Ka\\_nt's\n\n- (none)")

    const sparse = debateHistoryMarkdown(base({ plan: { evidence: "with" } as never }))
    expect(sparse.match(/- \(none\)/g)).toHaveLength(2)
  })

  it("groups the transcript by phase, names speakers, and drops blank or malformed lines", () => {
    const md = debateHistoryMarkdown(
      base({
        history: [
          { sender: "User", text: "Opening", phase: "Opening Statements" },
          { sender: "Bot", text: "Reply", phase: "Opening Statements" },
          { sender: "Judge", text: "Hmm", phase: "Cross-Examination" },
          { sender: "", text: "Anon" },
          { sender: "User", text: "   " },
          null as never,
          { sender: "User", text: 5 as never },
        ],
      }),
    )
    expect(md.match(/### Opening Statements/g)).toHaveLength(1)
    expect(md).toContain("**You:** Opening")
    expect(md).toContain("**Kant:** Reply")
    expect(md).toContain("### Cross-Examination\n\n**Judge:** Hmm")
    expect(md).toContain("**Unknown:** Anon")
    expect(md).not.toContain("**You:**    ")
  })

  it("names the opponent generically for a bot line when the round has no bot name", () => {
    const md = debateHistoryMarkdown(base({ botName: "", history: [{ sender: "Bot", text: "Hi" }] }))
    expect(md).toContain("**Opponent:** Hi")
  })
})

describe("debateHistoryFilename edge cases", () => {
  it("uses the id when the topic has no letters, and omits the date for a bad timestamp", () => {
    expect(debateHistoryFilename({ id: "ab-12!cd", topic: "???", createdAt: 0 })).toBe("practice-round-ab-12cd.md")
    expect(debateHistoryFilename({ id: "", topic: undefined as never, createdAt: Number.NaN })).toBe("practice-round-round.md")
  })

  it("strips accents and truncates long topics without a trailing hyphen", () => {
    const name = debateHistoryFilename({ id: "x", topic: `Café ${"a".repeat(55)} bbbbbb`, createdAt: 1_700_000_000 })
    expect(name.startsWith("practice-round-2023-11-14-cafe-aaaa")).toBe(true)
    expect(name.endsWith(".md")).toBe(true)
    expect(name).not.toContain("--")
  })
})

describe("debateHistoryCollectionMarkdown edge cases", () => {
  const now = Date.UTC(2024, 0, 2, 3, 4)

  it("says there is nothing to download for an empty list", () => {
    const md = debateHistoryCollectionMarkdown([], { now })
    expect(md).toContain("- **Rounds:** 0 rounds")
    expect(md).toContain("No rounds to download.")
    expect(md).toContain("- **Downloaded:** 2024-01-02 03:04 UTC")
  })

  it("states a filtered count, the filter, the record and a contents list", () => {
    const md = debateHistoryCollectionMarkdown(
      [
        base({ outcome: verdict("User") }),
        base({ id: "b", topic: "", botName: "", outcome: "User conceded" }),
      ],
      { total: 9, now, filter: { query: "  tariff   *x*  ", result: "won" } },
    )
    expect(md).toContain("- **Rounds:** 2 of 9 rounds")
    expect(md).toContain("- **Filtered by:** Search: “tariff \\*x\\*” · Result: Won")
    expect(md).toContain("1. Tariffs — vs Kant · Won")
    expect(md).toContain("2. Untitled round — vs Opponent · Conceded")
    expect(md).toContain("## Tariffs")
  })

  it("uses the singular for one round, and ignores a total smaller than the list", () => {
    const one = debateHistoryCollectionMarkdown([base()], { now })
    expect(one).toContain("- **Rounds:** 1 round\n")
    const small = debateHistoryCollectionMarkdown([base(), base({ id: "c" })], { total: 1, now })
    expect(small).toContain("2 of 2 rounds")
    expect(small).not.toContain("Filtered by")
  })

  it("filters by result alone or query alone", () => {
    expect(debateHistoryCollectionMarkdown([base()], { now, filter: { result: "conceded" } })).toContain(
      "- **Filtered by:** Result: Conceded",
    )
    expect(debateHistoryCollectionMarkdown([base()], { now, filter: { query: "x" } })).toContain(
      "- **Filtered by:** Search: “x”",
    )
  })
})

describe("browser client error paths and search", () => {
  let fetchMock: ReturnType<typeof vi.fn>

  const ok = (body: unknown) => ({ ok: true, json: async () => body }) as unknown as Response
  const fail = (body: unknown | Error) =>
    ({
      ok: false,
      json: async () => {
        if (body instanceof Error) throw body
        return body
      },
    }) as unknown as Response

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("surfaces the server's message from a failed POST, and just the label when the body is empty or not JSON", async () => {
    fetchMock.mockResolvedValueOnce(fail({ error: "Bad topic" }))
    await expect(judgeDebate({ history: [] } as never)).rejects.toThrow(/: Bad topic$/)
    fetchMock.mockResolvedValueOnce(fail({}))
    await expect(concedeDebate({ debateId: "d" } as never)).rejects.toThrow(/^[^:]+$/)
    fetchMock.mockResolvedValueOnce(fail(new SyntaxError("not json")))
    await expect(createDebate({ botName: "Yoda" } as never)).rejects.toThrow(/^[^:]+$/)
    fetchMock.mockResolvedValueOnce(fail(null))
    await expect(saveRoundDebrief("d", { personaId: "p", text: "t" })).rejects.toThrow(/^[^:]+$/)
  })

  it("surfaces failures when listing history, with or without a server message", async () => {
    fetchMock.mockResolvedValueOnce(fail({ error: "Cursor invalid" }))
    await expect(listDebateHistoryPage({ cursor: "bad" })).rejects.toThrow("Failed to load debate history: Cursor invalid")
    fetchMock.mockResolvedValueOnce(fail(null))
    await expect(listDebateHistoryPage()).rejects.toThrow("Failed to load debate history")
  })

  it("lists a page with its cursor encoded, tolerating a malformed payload", async () => {
    fetchMock.mockResolvedValueOnce(ok({ debates: "nope", nextCursor: 5 }))
    expect(await listDebateHistoryPage({ cursor: "a b&c" })).toEqual({ debates: [] })
    expect(fetchMock.mock.lastCall?.[0]).toContain("/history?cursor=a%20b%26c")
    fetchMock.mockResolvedValueOnce(ok({ debates: [{ id: "1" }], nextCursor: "n2" }))
    expect(await listDebateHistoryPage()).toEqual({ debates: [{ id: "1" }], nextCursor: "n2" })
    fetchMock.mockResolvedValueOnce(ok(null))
    expect(await listDebateHistoryPage()).toEqual({ debates: [] })
  })

  it("looks one round up by id: the record, null on 404, the server's message otherwise", async () => {
    fetchMock.mockResolvedValueOnce(ok({ debate: { id: "7", topic: "Tariffs" } }))
    expect(await getDebateFromHistory("d 7", { baseUrl: "/api/x" })).toEqual({ id: "7", topic: "Tariffs" })
    expect(fetchMock.mock.lastCall?.[0]).toBe("/api/x/history?id=d%207")
    expect(fetchMock.mock.lastCall?.[1]).toMatchObject({ method: "GET", credentials: "include" })
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) } as unknown as Response)
    expect(await getDebateFromHistory("7")).toBeNull()
    fetchMock.mockResolvedValueOnce(ok({ debate: { topic: "no id" } }))
    expect(await getDebateFromHistory("7")).toBeNull()
    fetchMock.mockResolvedValueOnce(fail({ error: "Sign in to view your debate history." }))
    await expect(getDebateFromHistory("7")).rejects.toThrow(
      "Couldn't look up the linked round: Sign in to view your debate history.",
    )
    fetchMock.mockResolvedValueOnce(fail(new Error("bad body")))
    await expect(getDebateFromHistory("7")).rejects.toThrow(/^Couldn't look up the linked round$/)
  })

  it("rejects a failed delete with the server's message or a generic one", async () => {
    fetchMock.mockResolvedValueOnce(fail({ error: "This round is no longer in your account." }))
    await expect(deleteDebateFromHistory("d 1")).rejects.toThrow(
      "Couldn't remove this round: This round is no longer in your account.",
    )
    expect(fetchMock.mock.lastCall?.[0]).toContain("/history?id=d%201")
    fetchMock.mockResolvedValueOnce(fail(new Error("bad body")))
    await expect(deleteDebateFromHistory("d")).rejects.toThrow("Couldn't remove this round")
    fetchMock.mockResolvedValueOnce(fail({}))
    await expect(deleteDebateFromHistory("d")).rejects.toThrow(/^Couldn't remove this round$/)
    fetchMock.mockResolvedValueOnce(ok({ deleted: true }))
    await expect(deleteDebateFromHistory("d")).resolves.toBeUndefined()
  })

  it("links a round to its doc with a PATCH, and rejects with the server's message", async () => {
    fetchMock.mockResolvedValueOnce(ok({ linked: true, docId: 9 }))
    await expect(linkRoundDoc("d 1", 9, { baseUrl: "/api/vsbot" })).resolves.toBe(true)
    const [url, init] = fetchMock.mock.lastCall as [string, RequestInit]
    expect(url).toBe("/api/vsbot/history")
    expect(init.method).toBe("PATCH")
    expect(JSON.parse(String(init.body))).toEqual({ debateId: "d 1", docId: 9 })
    fetchMock.mockResolvedValueOnce(ok({ linked: false }))
    await expect(linkRoundDoc("d", 9)).resolves.toBe(false)
    fetchMock.mockResolvedValueOnce(ok(null))
    await expect(linkRoundDoc("d", 9)).resolves.toBe(false)
    fetchMock.mockResolvedValueOnce(fail({ error: "This round or file is no longer in your account." }))
    await expect(linkRoundDoc("d", 9)).rejects.toThrow(
      "Couldn't link this round to its doc: This round or file is no longer in your account.",
    )
    fetchMock.mockResolvedValueOnce(fail(new Error("bad body")))
    await expect(linkRoundDoc("d", 9)).rejects.toThrow(/^Couldn't link this round to its doc$/)
  })

  it("prepareCase posts to /prep and unwraps the brief, or throws with the server's reason", async () => {
    const brief = { summary: "S", yourArguments: [], opponentArguments: [], generated: true }
    fetchMock.mockResolvedValueOnce(ok({ brief }))
    expect(await prepareCase({ botName: "Yoda", botLevel: "Hard", topic: "t", stance: "for" })).toEqual(brief)
    expect(fetchMock.mock.lastCall?.[0]).toMatch(/\/prep$/)
    expect(fetchMock.mock.lastCall?.[1]).toMatchObject({ method: "POST" })

    fetchMock.mockResolvedValueOnce(fail({ error: "missing topic" }))
    await expect(prepareCase({ botName: "Yoda", botLevel: "Hard", topic: "", stance: "for" })).rejects.toThrow(
      "Failed to prepare the case: missing topic",
    )
  })

  it("findPrepEvidence makes no request for a topic made only of filler words", async () => {
    expect(await findPrepEvidence("Should the?")).toEqual({ cards: [], cases: [] })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("findPrepEvidence maps cards and case outlines, stripping markup and dropping untagged rows", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.includes("searchOutlines=1")
        ? ok({
            results: [
              { id: 9, tag: "Michigan AB Aff", cite_short: "Michigan AB", side: "aff" },
              { tag: "" },
              { tag: "No owner" },
              "junk",
            ],
          })
        : ok({
            results: [
              { id: 1, tag: "<b>Tariffs</b> hurt", cite_short: "Smith 24", summary: "<p>Long  text</p>", side: "neg" },
              { tag: "Fallback cite", cite: "Jones 23" },
              { tag: "<i></i>" },
              null,
            ],
          }),
    )
    const result = await findPrepEvidence("Should tariffs be raised?", { searchUrl: "/s", maxCards: 5, maxCases: 1 })
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      "/s?q=tariffs%20raised",
      "/s?q=tariffs%20raised&searchOutlines=1",
    ])
    expect(result.cards).toEqual([
      { id: "1", tag: "Tariffs hurt", cite: "Smith 24", excerpt: "Long text", side: "neg" },
      { id: undefined, tag: "Fallback cite", cite: "Jones 23", excerpt: undefined, side: undefined },
    ])
    expect(result.cases).toEqual([{ id: "9", title: "Michigan AB Aff", owner: "Michigan AB", side: "aff" }])
  })

  it("findPrepEvidence treats a failed, throwing or malformed search as no results, but rethrows an abort", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false } as Response)
    fetchMock.mockRejectedValueOnce(new Error("network"))
    expect(await findPrepEvidence("tariffs")).toEqual({ cards: [], cases: [] })

    fetchMock.mockResolvedValue(ok({ results: "not-an-array" }))
    expect(await findPrepEvidence("tariffs")).toEqual({ cards: [], cases: [] })

    const controller = new AbortController()
    controller.abort()
    fetchMock.mockRejectedValue(new DOMException("aborted", "AbortError"))
    await expect(findPrepEvidence("tariffs", { signal: controller.signal })).rejects.toThrow("aborted")
  })
})
