/**
 * @fileoverview Compatibility suite for the Response AI re-exports that still
 * use the older speech-fallacy names.
 */
import { describe, expect, it } from "vite-plus/test"
import {
  DEFAULT_SPEECH_FALLACY_PROMPT,
  MAX_SPEECH_FALLACY_CHARS,
  buildSpeechFallacyUserPrompt,
  parseSpeechFallacyAiResponse,
} from "../src/round/speech-fallacy-ai"

describe("buildSpeechFallacyUserPrompt (compat)", () => {
  it("labels the speech and includes its text", () => {
    expect(buildSpeechFallacyUserPrompt("1AC", "  Plan text  ")).toContain("Speech: 1AC")
    expect(buildSpeechFallacyUserPrompt("1AC", "  Plan text  ")).toContain("Plan text")
  })

  it("notes when the speech is empty", () => {
    expect(buildSpeechFallacyUserPrompt("AC", "   ")).toContain("no text yet")
  })

  it("truncates very long speeches", () => {
    const long = "x".repeat(MAX_SPEECH_FALLACY_CHARS + 50)
    const built = buildSpeechFallacyUserPrompt("2AC", long)
    expect(built.length).toBeLessThan(long.length + 200)
  })
})

describe("parseSpeechFallacyAiResponse (compat)", () => {
  const valid = {
    summary: "One lane.",
    arguments: [
      {
        argument: "Space",
        excerpt: "mining",
        responses: [{ title: "No solvency", rationale: "Soft.", source: "coach" }],
        offcases: [{ title: "Politics DA", rationale: "Common.", source: "caselist" }],
      },
    ],
  }

  it("parses Response AI JSON under the legacy name", () => {
    expect(parseSpeechFallacyAiResponse(JSON.stringify(valid))).toEqual(valid)
  })
})

describe("DEFAULT_SPEECH_FALLACY_PROMPT (compat)", () => {
  it("is the Response AI prompt", () => {
    expect(DEFAULT_SPEECH_FALLACY_PROMPT).toContain("OFFCASE")
    expect(DEFAULT_SPEECH_FALLACY_PROMPT).toContain("JSON")
  })
})
