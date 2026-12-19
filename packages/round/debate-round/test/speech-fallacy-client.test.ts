/**
 * @fileoverview Compatibility suite for the Response AI client re-export.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { requestSpeechFallacyAnalysis } from "../src/round/speech-fallacy-client"
import { DEFAULT_SPEECH_FALLACY_PROMPT } from "../src/round/speech-fallacy-ai"

const VALID_REPLY_TEXT = JSON.stringify({
  summary: "Lead Politics.",
  arguments: [
    {
      argument: "Space",
      excerpt: "mining",
      responses: [{ title: "No solvency", rationale: "Soft.", source: "coach" }],
      offcases: [{ title: "Politics DA", rationale: "Common.", source: "caselist" }],
    },
  ],
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("requestSpeechFallacyAnalysis (compat)", () => {
  it("posts to /api/reason-ai and returns Response AI JSON", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ text: VALID_REPLY_TEXT }),
    })) as unknown as typeof fetch
    vi.stubGlobal("fetch", fetchMock)

    const result = await requestSpeechFallacyAnalysis({
      speechName: "1AC",
      speechText: "Asteroid mining.",
      prompt: DEFAULT_SPEECH_FALLACY_PROMPT,
    })

    expect(result.arguments[0].offcases[0].title).toBe("Politics DA")
    expect((fetchMock as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe("/api/reason-ai")
  })
})
