/**
 * @fileoverview Pure prompt-building and response-parsing for on-demand
 * speech fallacy analysis. The round sidebar opens a modal with this default
 * prompt (editable); submitting runs it through `/api/reason-ai` via
 * `speech-fallacy-client.ts`. Kept fetch-free so Vitest can cover prompt and
 * parse without mocking the network.
 *
 * @module round/speech-fallacy-ai
 */

/** Longest speech body quoted into the user turn, in characters. */
export const MAX_SPEECH_FALLACY_CHARS = 20_000;

/**
 * Default instructions shown in the speech fallacy modal. The debater can
 * edit these before submitting. Asks for suggestions plus a warrant read on
 * each possible logic flaw — prompts to look closer, not verdicts.
 */
export const DEFAULT_SPEECH_FALLACY_PROMPT = `You are a debate coach reviewing one speech for possible logic flaws.

For each possible flaw you flag:
1. Name the kind of flaw (e.g. false dichotomy, straw man, ad hominem, unwarranted leap, missing internal link, overclaim).
2. Quote a short excerpt from the speech that raises the concern.
3. Suggestion — what the debater should check or how to tighten the argument.
4. Warrant analysis — explain whether the claim's warrants actually support the conclusion, what is missing, and how an opponent would attack the link.

Rules:
- Critique the argument, not the speaker.
- Flags are worth a second look, not a verdict that the speech "is" fallacious.
- If the speech looks clean, return an empty flaws list and say so in the summary.
- Reply with JSON only, matching this shape:
{
  "summary": "<1-2 sentence overview>",
  "flaws": [
    {
      "kind": "<flaw kind>",
      "excerpt": "<short quote>",
      "suggestion": "<what to check or fix>",
      "warrantAnalysis": "<how the warrants do or do not support the claim>"
    }
  ]
}`;

/** One possible logic flaw with a suggestion and warrant analysis. */
export type SpeechFallacyFlaw = {
  kind: string;
  excerpt: string;
  suggestion: string;
  warrantAnalysis: string;
};

/** Parsed model reply for a speech fallacy analysis. */
export type SpeechFallacyAnalysisResult = {
  summary: string;
  flaws: SpeechFallacyFlaw[];
};

/**
 * User-turn content: the speech name and body the model should analyze under
 * the (possibly edited) system prompt.
 */
export function buildSpeechFallacyUserPrompt(speechName: string, speechText: string): string {
  const body = (speechText ?? "").trim().slice(0, MAX_SPEECH_FALLACY_CHARS);
  const text = body || "(This speech has no text yet.)";
  return `Speech: ${speechName}\n\n${text}`;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validateFlaws(value: unknown): SpeechFallacyFlaw[] | null {
  if (!Array.isArray(value)) return null;
  const flaws: SpeechFallacyFlaw[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) continue;
    const candidate = entry as Record<string, unknown>;
    const kind = candidate["kind"];
    const excerpt = candidate["excerpt"];
    const suggestion = candidate["suggestion"];
    const warrantAnalysis = candidate["warrantAnalysis"];
    if (
      !isNonEmptyString(kind) ||
      !isNonEmptyString(excerpt) ||
      !isNonEmptyString(suggestion) ||
      !isNonEmptyString(warrantAnalysis)
    ) {
      continue;
    }
    flaws.push({
      kind: kind.trim(),
      excerpt: excerpt.trim(),
      suggestion: suggestion.trim(),
      warrantAnalysis: warrantAnalysis.trim(),
    });
  }
  return flaws;
}

function validateResult(value: unknown): SpeechFallacyAnalysisResult | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Record<string, unknown>;
  const summary = candidate["summary"];
  if (!isNonEmptyString(summary)) return null;
  const flaws = validateFlaws(candidate["flaws"]);
  if (flaws === null) return null;
  return { summary: summary.trim(), flaws };
}

function extractFirstJsonObject(raw: string): string | null {
  const match = raw.match(/\{[\s\S]*\}/);
  return match ? match[0] : null;
}

/**
 * Tolerantly parses a model reply into a `SpeechFallacyAnalysisResult`.
 * Returns `null` when the reply is empty, not JSON, or missing required fields.
 */
export function parseSpeechFallacyAiResponse(raw: string): SpeechFallacyAnalysisResult | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    return validateResult(JSON.parse(trimmed));
  } catch {
    // Fall through to extraction.
  }

  const extracted = extractFirstJsonObject(trimmed);
  if (!extracted) return null;

  try {
    return validateResult(JSON.parse(extracted));
  } catch {
    return null;
  }
}
