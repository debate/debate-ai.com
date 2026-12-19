/**
 * @fileoverview `requestCardScoringAiAssessment`: the request it sends to the
 * AI proxy and how each failure (non-OK with/without a JSON error body,
 * unparseable reply) turns into an error message. `fetch` is a stub; the
 * prompt builder and response parser are real.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { requestCardScoringAiAssessment } from "../src/lib/llm-card-scoring-client";
import { CARD_SCORING_AI_SYSTEM_PROMPT } from "../src/lib/llm-card-scoring-ai";

const card = { text: "Warming causes extinction.", argBlockKeywords: ["warming", "extinction"] };

const assessment = {
  overallScore: 82,
  verdict: "Solid card.",
  notes: {
    relevance: "On point",
    clarity: "Clear",
    uniqueness: "Common",
    evidenceQuality: "Peer reviewed",
    usability: "Cuttable",
  },
};

const stubFetch = (response: Partial<Response> & { json?: () => Promise<unknown> }) => {
  const fn = vi.fn(async () => response as Response);
  vi.stubGlobal("fetch", fn);
  return fn;
};

afterEach(() => vi.unstubAllGlobals());

describe("requestCardScoringAiAssessment", () => {
  it("posts the system prompt and card to the proxy and returns the parsed assessment", async () => {
    const fn = stubFetch({ ok: true, json: async () => ({ text: JSON.stringify(assessment) }) });
    await expect(requestCardScoringAiAssessment(card)).resolves.toEqual(assessment);

    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/reason-ai");
    expect(init.method).toBe("POST");
    const body = JSON.parse(init.body as string);
    expect(body.system).toBe(CARD_SCORING_AI_SYSTEM_PROMPT);
    expect(body.maxTokens).toBe(512);
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].content).toContain("Warming causes extinction.");
    expect(body.messages[0].content).toContain("warming");
  });

  it("uses a custom endpoint", async () => {
    const fn = stubFetch({ ok: true, json: async () => ({ text: JSON.stringify(assessment) }) });
    await requestCardScoringAiAssessment(card, "/custom");
    expect((fn.mock.calls[0] as unknown[])[0]).toBe("/custom");
  });

  it("tolerates a reply wrapped in a code fence", async () => {
    stubFetch({ ok: true, json: async () => ({ text: "```json\n" + JSON.stringify(assessment) + "\n```" }) });
    await expect(requestCardScoringAiAssessment(card)).resolves.toEqual(assessment);
  });

  it("surfaces the proxy's error message", async () => {
    stubFetch({ ok: false, status: 401, json: async () => ({ error: "Sign in to use AI features." }) });
    await expect(requestCardScoringAiAssessment(card)).rejects.toThrow("Sign in to use AI features.");
  });

  it.each([
    ["a JSON body without an error", async () => ({})],
    ["a body that is not JSON", async () => Promise.reject(new SyntaxError("bad json"))],
  ])("falls back to the status code for %s", async (_label, json) => {
    stubFetch({ ok: false, status: 503, json });
    await expect(requestCardScoringAiAssessment(card)).rejects.toThrow("AI assessment request failed (503).");
  });

  it.each([
    ["missing text", {}],
    ["non-JSON text", { text: "sorry, I can't" }],
    ["JSON of the wrong shape", { text: JSON.stringify({ overallScore: "high" }) }],
  ])("rejects an unparseable reply: %s", async (_label, payload) => {
    stubFetch({ ok: true, json: async () => payload });
    await expect(requestCardScoringAiAssessment(card)).rejects.toThrow(
      "AI returned a response that couldn't be parsed as a card assessment.",
    );
  });
});
