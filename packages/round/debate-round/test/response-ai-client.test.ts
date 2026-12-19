import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  fetchResponseAiCaselistEvidence,
  requestResponseAiAnalysis,
} from "../src/round/response-ai-client"
import { DEFAULT_RESPONSE_AI_PROMPT } from "../src/round/response-ai"

const VALID_REPLY_TEXT = JSON.stringify({
  summary: "Prioritize Politics and States.",
  arguments: [
    {
      argument: "Space advantage",
      excerpt: "asteroid mining",
      responses: [
        { title: "No solvency", rationale: "Timelines are soft.", source: "coach" },
      ],
      offcases: [
        { title: "Politics DA", rationale: "Common vs space.", source: "Emory GY" },
      ],
    },
  ],
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("requestResponseAiAnalysis", () => {
  it("posts the edited prompt, speech, and caselist evidence to /api/reason-ai", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ text: VALID_REPLY_TEXT }),
    })) as unknown as typeof fetch
    vi.stubGlobal("fetch", fetchMock)

    const result = await requestResponseAiAnalysis({
      speechName: "1AC",
      speechText: "Asteroid mining solves the economy.",
      prompt: `${DEFAULT_RESPONSE_AI_PROMPT}\nPrefer DAs.`,
      settings: { topN: 5, useCaselist: true },
      evidence: {
        seasonYear: 2026,
        similarAffs: [],
        offcases: [
          { kind: "offcase", title: "Politics DA", score: 3, count: 2, similarAff: "1AC Space" },
        ],
        cards: [],
      },
    })

    expect(result.arguments[0].offcases[0].title).toBe("Politics DA")
    const [endpoint, init] = (fetchMock as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(endpoint).toBe("/api/reason-ai")
    const body = JSON.parse((init as RequestInit).body as string)
    expect(body.system).toContain("Prefer DAs.")
    expect(body.messages[0].content).toContain("1AC")
    expect(body.messages[0].content).toContain("Politics DA")
    expect(body.maxTokens).toBe(4096)
  })

  it("throws when the prompt is blank", async () => {
    await expect(
      requestResponseAiAnalysis({ speechName: "AC", speechText: "x", prompt: "  " }),
    ).rejects.toThrow("Enter a prompt before analyzing.")
  })

  it("throws the server's error message when the request fails", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 401,
      json: async () => ({ error: "Sign in to use AI features." }),
    })) as unknown as typeof fetch
    vi.stubGlobal("fetch", fetchMock)

    await expect(
      requestResponseAiAnalysis({
        speechName: "AC",
        speechText: "x",
        prompt: DEFAULT_RESPONSE_AI_PROMPT,
      }),
    ).rejects.toThrow("Sign in to use AI features.")
  })

  it("throws when the reply cannot be parsed", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ text: "not json" }),
    })) as unknown as typeof fetch
    vi.stubGlobal("fetch", fetchMock)

    await expect(
      requestResponseAiAnalysis({
        speechName: "AC",
        speechText: "x",
        prompt: DEFAULT_RESPONSE_AI_PROMPT,
      }),
    ).rejects.toThrow("couldn't be parsed")
  })
})

describe("fetchResponseAiCaselistEvidence", () => {
  it("skips the network when caselist lookup is disabled", async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch)
    const evidence = await fetchResponseAiCaselistEvidence({
      speechText: "asteroid mining colonization",
      settings: { useCaselist: false },
    })
    expect(evidence).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("requests /api/response-ai/caselist with keywords", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      expect(String(url)).toContain("/api/response-ai/caselist?")
      expect(String(url)).toContain("q=")
      return {
        ok: true,
        status: 200,
        json: async () => ({
          seasonYear: 2026,
          similarAffs: [{ kind: "similar-aff", title: "1AC - Space", score: 2, count: 1 }],
          offcases: [],
          cards: [],
        }),
      }
    }) as unknown as typeof fetch
    vi.stubGlobal("fetch", fetchMock)

    const evidence = await fetchResponseAiCaselistEvidence({
      speechText: "asteroid mining colonization economy",
      settings: { useCaselist: true, topN: 5, thisSeasonOnly: true },
    })
    expect(evidence?.similarAffs[0].title).toBe("1AC - Space")
  })
})
