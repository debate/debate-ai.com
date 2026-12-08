import { afterEach, describe, expect, it, vi } from "vitest"
import { requestSpeechFallacyAnalysis } from "../src/round/speech-fallacy-client"
import { DEFAULT_SPEECH_FALLACY_PROMPT } from "../src/round/speech-fallacy-ai"

const VALID_REPLY_TEXT = JSON.stringify({
  summary: "Check the dichotomy.",
  flaws: [
    {
      kind: "False dichotomy",
      excerpt: "either this or that",
      suggestion: "Name another option.",
      warrantAnalysis: "No warrant that these are exhaustive.",
    },
  ],
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("requestSpeechFallacyAnalysis", () => {
  it("posts the edited prompt and speech to /api/reason-ai", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ text: VALID_REPLY_TEXT }),
    })) as unknown as typeof fetch
    vi.stubGlobal("fetch", fetchMock)

    const result = await requestSpeechFallacyAnalysis({
      speechName: "1AC",
      speechText: "Either this or that.",
      prompt: `${DEFAULT_SPEECH_FALLACY_PROMPT}\nBe strict.`,
    })

    expect(result.flaws[0].kind).toBe("False dichotomy")
    const [endpoint, init] = (fetchMock as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(endpoint).toBe("/api/reason-ai")
    const body = JSON.parse((init as RequestInit).body as string)
    expect(body.system).toContain("Be strict.")
    expect(body.messages[0].content).toContain("1AC")
    expect(body.messages[0].content).toContain("Either this or that.")
    expect(body.maxTokens).toBe(2048)
  })

  it("throws when the prompt is blank", async () => {
    await expect(
      requestSpeechFallacyAnalysis({ speechName: "AC", speechText: "x", prompt: "  " }),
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
      requestSpeechFallacyAnalysis({
        speechName: "AC",
        speechText: "x",
        prompt: DEFAULT_SPEECH_FALLACY_PROMPT,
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
      requestSpeechFallacyAnalysis({
        speechName: "AC",
        speechText: "x",
        prompt: DEFAULT_SPEECH_FALLACY_PROMPT,
      }),
    ).rejects.toThrow("couldn't be parsed")
  })
})
