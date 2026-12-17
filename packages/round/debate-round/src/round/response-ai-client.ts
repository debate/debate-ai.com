/**
 * @fileoverview Network calls for Response AI: caselist / card lookup for
 * similar affs this season, then `/api/reason-ai` with the editable prompt.
 * Prompt/parse stay in `response-ai.ts` so they unit-test without `fetch`.
 *
 * @module round/response-ai-client
 */

import {
  DEFAULT_RESPONSE_AI_SETTINGS,
  buildResponseAiUserPrompt,
  extractResponseAiKeywords,
  parseResponseAiResponse,
  type ResponseAiCaselistEvidence,
  type ResponseAiResult,
  type ResponseAiSettings,
} from "./response-ai";

/** Structured suggestions can be long when every argument has top-N lists. */
const MAX_TOKENS = 4096;

/**
 * Loads ranked caselist offcases / cards for similar affs matching the speech.
 * Returns `null` when the lookup is skipped or the request fails soft.
 */
export async function fetchResponseAiCaselistEvidence(
  input: {
    speechText: string;
    settings?: Partial<ResponseAiSettings>;
  },
  endpoint = "/api/response-ai/caselist",
): Promise<ResponseAiCaselistEvidence | null> {
  const settings = { ...DEFAULT_RESPONSE_AI_SETTINGS, ...input.settings };
  if (!settings.useCaselist) return null;

  const keywords = extractResponseAiKeywords(input.speechText);
  if (keywords.length === 0) return null;

  const params = new URLSearchParams();
  params.set("q", keywords.join(" "));
  params.set("topN", String(Math.max(1, settings.topN)));
  if (settings.thisSeasonOnly) params.set("thisSeasonOnly", "1");
  if (!settings.includeOffcases) params.set("includeOffcases", "0");
  if (!settings.includeCards) params.set("includeCards", "0");

  const res = await fetch(`${endpoint}?${params}`, { method: "GET" });
  if (!res.ok) return null;

  try {
    const json = (await res.json()) as ResponseAiCaselistEvidence;
    if (!json || typeof json.seasonYear !== "number") return null;
    return {
      seasonYear: json.seasonYear,
      similarAffs: Array.isArray(json.similarAffs) ? json.similarAffs : [],
      offcases: Array.isArray(json.offcases) ? json.offcases : [],
      cards: Array.isArray(json.cards) ? json.cards : [],
    };
  } catch {
    return null;
  }
}

/**
 * Requests Response AI suggestions from `/api/reason-ai` (or `endpoint`).
 * Optionally attaches caselist evidence already fetched by the caller.
 */
export async function requestResponseAiAnalysis(
  input: {
    speechName: string;
    speechText: string;
    prompt: string;
    settings?: Partial<ResponseAiSettings>;
    evidence?: ResponseAiCaselistEvidence | null;
  },
  endpoint = "/api/reason-ai",
): Promise<ResponseAiResult> {
  const system = input.prompt.trim();
  if (!system) {
    throw new Error("Enter a prompt before analyzing.");
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      system,
      messages: [
        {
          role: "user",
          content: buildResponseAiUserPrompt({
            speechName: input.speechName,
            speechText: input.speechText,
            evidence: input.evidence,
            settings: input.settings,
          }),
        },
      ],
      maxTokens: MAX_TOKENS,
    }),
  });

  if (!res.ok) {
    let detail = "";
    try {
      const payload = (await res.json()) as { error?: string };
      detail = payload?.error ?? "";
    } catch {
      // Body wasn't JSON.
    }
    throw new Error(detail || `Response AI request failed (${res.status}).`);
  }

  const json = (await res.json()) as { text?: string };
  const result = parseResponseAiResponse(json.text ?? "");
  if (!result) {
    throw new Error("AI returned a response that couldn't be parsed as Response AI suggestions.");
  }
  return result;
}

/** @deprecated Use {@link requestResponseAiAnalysis}. */
export async function requestSpeechFallacyAnalysis(
  input: { speechName: string; speechText: string; prompt: string },
  endpoint = "/api/reason-ai",
): Promise<ResponseAiResult> {
  return requestResponseAiAnalysis(input, endpoint);
}
