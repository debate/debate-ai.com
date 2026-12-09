/**
 * @fileoverview Network call for on-demand speech fallacy analysis.
 * Posts the (editable) prompt plus speech text to `/api/reason-ai`, the same
 * Anthropic proxy used by case-choice and YouTube speech placement. Kept
 * separate from `speech-fallacy-ai.ts` so prompt/parse stay unit-testable
 * without mocking `fetch`.
 *
 * @module round/speech-fallacy-client
 */

import {
  buildSpeechFallacyUserPrompt,
  parseSpeechFallacyAiResponse,
  type SpeechFallacyAnalysisResult,
} from "./speech-fallacy-ai";

/** Structured analysis is a short JSON object per flaw. */
const MAX_TOKENS = 2048;

/**
 * Requests a speech fallacy analysis from `/api/reason-ai` (or `endpoint`).
 * `prompt` is the (possibly edited) system instructions; `speechText` is the
 * speech body. Throws with the server's `{ error }` when the request fails,
 * or when the reply cannot be parsed.
 */
export async function requestSpeechFallacyAnalysis(
  input: { speechName: string; speechText: string; prompt: string },
  endpoint = "/api/reason-ai",
): Promise<SpeechFallacyAnalysisResult> {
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
          content: buildSpeechFallacyUserPrompt(input.speechName, input.speechText),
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
    throw new Error(detail || `Speech fallacy analysis request failed (${res.status}).`);
  }

  const json = (await res.json()) as { text?: string };
  const result = parseSpeechFallacyAiResponse(json.text ?? "");
  if (!result) {
    throw new Error("AI returned a response that couldn't be parsed as a fallacy analysis.");
  }
  return result;
}
