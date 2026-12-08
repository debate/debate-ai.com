import { describe, expect, it } from "vitest"
import {
  DEFAULT_SPEECH_FALLACY_PROMPT,
  MAX_SPEECH_FALLACY_CHARS,
  buildSpeechFallacyUserPrompt,
  parseSpeechFallacyAiResponse,
} from "../src/round/speech-fallacy-ai"

describe("buildSpeechFallacyUserPrompt", () => {
  it("labels the speech and includes its text", () => {
    expect(buildSpeechFallacyUserPrompt("1AC", "  Plan text  ")).toBe("Speech: 1AC\n\nPlan text")
  })

  it("notes when the speech is empty", () => {
    expect(buildSpeechFallacyUserPrompt("AC", "   ")).toContain("no text yet")
  })

  it("truncates very long speeches", () => {
    const long = "x".repeat(MAX_SPEECH_FALLACY_CHARS + 50)
    const built = buildSpeechFallacyUserPrompt("2AC", long)
    expect(built.length).toBeLessThan(long.length)
    expect(built).toContain("x".repeat(40))
  })
})

describe("parseSpeechFallacyAiResponse", () => {
  const valid = {
    summary: "One concern.",
    flaws: [
      {
        kind: "False dichotomy",
        excerpt: "either a or b",
        suggestion: "Check for a third option.",
        warrantAnalysis: "No warrant excludes the middle.",
      },
    ],
  }

  it("parses a clean JSON reply", () => {
    expect(parseSpeechFallacyAiResponse(JSON.stringify(valid))).toEqual(valid)
  })

  it("parses a fenced or prose-wrapped reply", () => {
    const wrapped = `Here you go:\n\`\`\`json\n${JSON.stringify(valid)}\n\`\`\``
    expect(parseSpeechFallacyAiResponse(wrapped)).toEqual(valid)
  })

  it("allows an empty flaws list when the summary is present", () => {
    expect(parseSpeechFallacyAiResponse(JSON.stringify({ summary: "Clean.", flaws: [] }))).toEqual({
      summary: "Clean.",
      flaws: [],
    })
  })

  it("returns null for missing fields or empty input", () => {
    expect(parseSpeechFallacyAiResponse("")).toBeNull()
    expect(parseSpeechFallacyAiResponse("{}")).toBeNull()
    expect(parseSpeechFallacyAiResponse(JSON.stringify({ summary: "x", flaws: [{ kind: "a" }] }))).toEqual({
      summary: "x",
      flaws: [],
    })
  })
})

describe("DEFAULT_SPEECH_FALLACY_PROMPT", () => {
  it("asks for suggestions and warrant analysis as JSON", () => {
    expect(DEFAULT_SPEECH_FALLACY_PROMPT).toContain("warrant")
    expect(DEFAULT_SPEECH_FALLACY_PROMPT).toContain("warrantAnalysis")
    expect(DEFAULT_SPEECH_FALLACY_PROMPT).toContain("JSON")
  })
})
