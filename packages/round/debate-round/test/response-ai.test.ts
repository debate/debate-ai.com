import { describe, expect, it } from "vite-plus/test"
import {
  DEFAULT_RESPONSE_AI_PROMPT,
  MAX_RESPONSE_AI_SPEECH_CHARS,
  buildResponseAiUserPrompt,
  extractResponseAiKeywords,
  mergeResponseAiHits,
  parseResponseAiResponse,
  rankResponseAiHits,
  type ResponseAiCaselistHit,
} from "../src/round/response-ai"

describe("extractResponseAiKeywords", () => {
  it("keeps distinctive tokens and drops stopwords", () => {
    const keywords = extractResponseAiKeywords(
      "The affirmative space colonization advantage claims asteroid mining will solve the economy.",
      8,
    )
    expect(keywords).toContain("space")
    expect(keywords).toContain("colonization")
    expect(keywords).toContain("asteroid")
    expect(keywords).not.toContain("the")
    expect(keywords).not.toContain("will")
    expect(keywords).not.toContain("advantage")
  })
})

describe("buildResponseAiUserPrompt", () => {
  it("labels the speech and includes its text", () => {
    expect(buildResponseAiUserPrompt({ speechName: "1AC", speechText: "  Plan text  " })).toContain(
      "Speech: 1AC",
    )
    expect(buildResponseAiUserPrompt({ speechName: "1AC", speechText: "  Plan text  " })).toContain(
      "Plan text",
    )
  })

  it("notes when the speech is empty", () => {
    expect(buildResponseAiUserPrompt({ speechName: "AC", speechText: "   " })).toContain("no text yet")
  })

  it("truncates very long speeches", () => {
    const long = "x".repeat(MAX_RESPONSE_AI_SPEECH_CHARS + 50)
    const built = buildResponseAiUserPrompt({ speechName: "2AC", speechText: long })
    expect(built.length).toBeLessThan(long.length + 200)
  })

  it("appends caselist evidence when enabled", () => {
    const built = buildResponseAiUserPrompt({
      speechName: "1AC",
      speechText: "Space aff.",
      settings: { useCaselist: true, includeOffcases: true, includeCards: true, topN: 5 },
      evidence: {
        seasonYear: 2026,
        similarAffs: [
          {
            kind: "similar-aff",
            title: "1AC - Space Col",
            score: 4,
            count: 2,
            school: "Emory",
            team: "GY",
          },
        ],
        offcases: [
          {
            kind: "offcase",
            title: "Politics DA",
            score: 5,
            count: 3,
            similarAff: "1AC - Space Col",
          },
        ],
        cards: [
          { kind: "card", title: "DA > Politics > Midterms", score: 6, count: 4, detail: "Link" },
        ],
      },
    })
    expect(built).toContain("Caselist evidence")
    expect(built).toContain("1AC - Space Col")
    expect(built).toContain("Politics DA")
    expect(built).toContain("DA > Politics > Midterms")
    expect(built).toContain("at most 5 responses")
  })
})

describe("parseResponseAiResponse", () => {
  const valid = {
    summary: "Two strong offcase lanes.",
    arguments: [
      {
        argument: "Space advantage",
        excerpt: "asteroid mining",
        responses: [
          { title: "No solvency", rationale: "Mining timelines are speculative.", source: "coach" },
        ],
        offcases: [
          {
            title: "Politics DA",
            rationale: "Common vs space affs this season.",
            source: "Emory GY",
          },
        ],
      },
    ],
  }

  it("parses a clean JSON reply", () => {
    expect(parseResponseAiResponse(JSON.stringify(valid))).toEqual(valid)
  })

  it("parses a fenced or prose-wrapped reply", () => {
    const wrapped = `Here you go:\n\`\`\`json\n${JSON.stringify(valid)}\n\`\`\``
    expect(parseResponseAiResponse(wrapped)).toEqual(valid)
  })

  it("allows an empty arguments list when the summary is present", () => {
    expect(
      parseResponseAiResponse(JSON.stringify({ summary: "Nothing usable.", arguments: [] })),
    ).toEqual({
      summary: "Nothing usable.",
      arguments: [],
    })
  })

  it("returns null for missing fields or empty input", () => {
    expect(parseResponseAiResponse("")).toBeNull()
    expect(parseResponseAiResponse("{}")).toBeNull()
    expect(parseResponseAiResponse(JSON.stringify({ summary: "x" }))).toBeNull()
  })
})

describe("rank and merge hits", () => {
  const hits: ResponseAiCaselistHit[] = [
    { kind: "offcase", title: "Politics DA", score: 2, count: 1 },
    { kind: "offcase", title: "politics da", score: 5, count: 2, school: "Westwood" },
    { kind: "offcase", title: "States CP", score: 4, count: 1 },
  ]

  it("merges duplicate titles and keeps the best score", () => {
    const merged = mergeResponseAiHits(hits)
    expect(merged).toHaveLength(2)
    const politics = merged.find((hit) => hit.title.toLowerCase() === "politics da")
    expect(politics?.score).toBe(5)
    expect(politics?.count).toBe(3)
    expect(politics?.school).toBe("Westwood")
  })

  it("ranks by score then count", () => {
    expect(rankResponseAiHits(mergeResponseAiHits(hits), 1)[0].title.toLowerCase()).toBe(
      "politics da",
    )
  })
})

describe("DEFAULT_RESPONSE_AI_PROMPT", () => {
  it("asks for top responses and offcases as JSON", () => {
    expect(DEFAULT_RESPONSE_AI_PROMPT).toContain("OFFCASE")
    expect(DEFAULT_RESPONSE_AI_PROMPT).toContain("responses")
    expect(DEFAULT_RESPONSE_AI_PROMPT).toContain("JSON")
  })
})
