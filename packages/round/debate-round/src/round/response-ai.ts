/**
 * @fileoverview Pure prompt-building and response-parsing for Response AI —
 * the FIAT sidebar tool that suggests top responses and offcases against the
 * speech's arguments, grounded in similar-aff caselist evidence this season.
 * Kept fetch-free so Vitest can cover prompt and parse without mocking the
 * network. The modal edits these defaults; submit goes through
 * `response-ai-client.ts`.
 *
 * @module round/response-ai
 */

/** Longest speech body quoted into the user turn, in characters. */
export const MAX_RESPONSE_AI_SPEECH_CHARS = 20_000;

/** How many response / offcase options to ask for per argument. */
export const DEFAULT_RESPONSE_AI_TOP_N = 5;

/** Settings shown beside the editable LLM prompt in the Response AI modal. */
export type ResponseAiSettings = {
  /** Pull similar-aff caselist cites / cards into the prompt. */
  useCaselist: boolean;
  /** Include Neg wiki offcase titles from paired rounds. */
  includeOffcases: boolean;
  /** Include Neg cards from the card corpus for this season. */
  includeCards: boolean;
  /** Restrict caselist lookup to the current season only. */
  thisSeasonOnly: boolean;
  /** Max ranked options per argument (responses and offcases each). */
  topN: number;
};

export const DEFAULT_RESPONSE_AI_SETTINGS: ResponseAiSettings = {
  useCaselist: true,
  includeOffcases: true,
  includeCards: true,
  thisSeasonOnly: true,
  topN: DEFAULT_RESPONSE_AI_TOP_N,
};

/**
 * Default system instructions shown in the Response AI modal. The debater can
 * edit these before submitting. Asks for top-N response and offcase options
 * argument by argument, using any caselist evidence supplied in the user turn.
 */
export const DEFAULT_RESPONSE_AI_PROMPT = `You are a debate coach helping the negative prepare responses.

Break the speech into its main arguments. For EACH argument:
1. Name the argument briefly and quote a short excerpt when helpful.
2. Suggest the top ${DEFAULT_RESPONSE_AI_TOP_N} on-case RESPONSE options (answers, turns, defense) ranked best-first.
3. Suggest the top ${DEFAULT_RESPONSE_AI_TOP_N} OFFCASE options (DAs, CPs, Ks, T/theory shells) that similar teams run against similar affs, ranked best-first.

When the user turn includes "Caselist evidence", prefer options that appear there and cite the school/team or card tag in \`source\`. Invent sparingly — mark invented options with source "coach".

Rules:
- Critique and strategize about the arguments, not the speaker.
- Keep each title short (a flow tag). Put the strategic reason in \`rationale\`.
- If the speech has no usable arguments, return an empty arguments list and say so in the summary.
- Reply with JSON only, matching this shape:
{
  "summary": "<1-2 sentence overview>",
  "arguments": [
    {
      "argument": "<argument name>",
      "excerpt": "<short quote or empty string>",
      "responses": [
        { "title": "<response tag>", "rationale": "<why>", "source": "<caselist school/team, card tag, or coach>" }
      ],
      "offcases": [
        { "title": "<offcase tag>", "rationale": "<why>", "source": "<caselist school/team, card tag, or coach>" }
      ]
    }
  ]
}`;

/** One ranked response or offcase suggestion. */
export type ResponseAiOption = {
  title: string;
  rationale: string;
  source: string;
};

/** Suggestions for one argument in the speech. */
export type ResponseAiArgument = {
  argument: string;
  excerpt: string;
  responses: ResponseAiOption[];
  offcases: ResponseAiOption[];
};

/** Parsed model reply for Response AI. */
export type ResponseAiResult = {
  summary: string;
  arguments: ResponseAiArgument[];
};

/** One caselist / card hit the API returns for grounding the prompt. */
export type ResponseAiCaselistHit = {
  kind: "similar-aff" | "offcase" | "card";
  title: string;
  score: number;
  count: number;
  school?: string;
  team?: string;
  similarAff?: string;
  detail?: string;
};

/** Caselist lookup payload attached to the user turn. */
export type ResponseAiCaselistEvidence = {
  seasonYear: number;
  similarAffs: ResponseAiCaselistHit[];
  offcases: ResponseAiCaselistHit[];
  cards: ResponseAiCaselistHit[];
};

const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "but",
  "if",
  "then",
  "than",
  "that",
  "this",
  "these",
  "those",
  "with",
  "from",
  "into",
  "onto",
  "over",
  "under",
  "for",
  "to",
  "of",
  "in",
  "on",
  "at",
  "by",
  "as",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "it",
  "its",
  "we",
  "our",
  "they",
  "their",
  "you",
  "your",
  "not",
  "no",
  "yes",
  "will",
  "would",
  "can",
  "could",
  "should",
  "must",
  "may",
  "also",
  "just",
  "about",
  "because",
  "which",
  "when",
  "where",
  "what",
  "who",
  "how",
  "why",
  "plan",
  "affirmative",
  "negative",
  "advantage",
  "contention",
  "argument",
  "debate",
  "speech",
  "round",
]);

/**
 * Pulls distinctive keywords from speech text for caselist / card lookup.
 * Drops short tokens and stopwords; keeps up to `limit` unique terms.
 */
export function extractResponseAiKeywords(speechText: string, limit = 8): string[] {
  const counts = new Map<string, number>();
  for (const raw of (speechText ?? "").toLowerCase().match(/[a-z][a-z0-9'-]{3,}/g) ?? []) {
    const token = raw.replace(/'+/g, "'");
    if (STOPWORDS.has(token)) continue;
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([token]) => token);
}

function formatHitLine(hit: ResponseAiCaselistHit): string {
  const who = [hit.school, hit.team].filter(Boolean).join(" ");
  const aff = hit.similarAff ? ` vs similar aff “${hit.similarAff}”` : "";
  const detail = hit.detail ? ` — ${hit.detail}` : "";
  const seen = hit.count > 1 ? ` (seen ${hit.count}×)` : "";
  return `- [${hit.kind}] ${hit.title}${who ? ` · ${who}` : ""}${aff}${seen}${detail}`;
}

/**
 * User-turn content: speech plus optional caselist evidence for grounding.
 */
export function buildResponseAiUserPrompt(input: {
  speechName: string;
  speechText: string;
  evidence?: ResponseAiCaselistEvidence | null;
  settings?: Partial<ResponseAiSettings>;
}): string {
  const settings = { ...DEFAULT_RESPONSE_AI_SETTINGS, ...input.settings };
  const body = (input.speechText ?? "").trim().slice(0, MAX_RESPONSE_AI_SPEECH_CHARS);
  const text = body || "(This speech has no text yet.)";
  const parts = [`Speech: ${input.speechName}`, "", text];

  if (settings.useCaselist && input.evidence) {
    const lines: string[] = [
      "",
      `Caselist evidence (season ${input.evidence.seasonYear}; prefer these when ranking):`,
    ];
    if (input.evidence.similarAffs.length > 0) {
      lines.push("Similar affs this season:");
      lines.push(...input.evidence.similarAffs.map(formatHitLine));
    }
    if (settings.includeOffcases && input.evidence.offcases.length > 0) {
      lines.push("Offcases similar teams ran against those affs:");
      lines.push(...input.evidence.offcases.map(formatHitLine));
    }
    if (settings.includeCards && input.evidence.cards.length > 0) {
      lines.push("Neg cards / blocks matching this aff:");
      lines.push(...input.evidence.cards.map(formatHitLine));
    }
    if (lines.length > 2) parts.push(...lines);
  }

  parts.push(
    "",
    `Return at most ${Math.max(1, settings.topN)} responses and ${Math.max(1, settings.topN)} offcases per argument.`,
  );
  return parts.join("\n");
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validateOptions(value: unknown): ResponseAiOption[] {
  if (!Array.isArray(value)) return [];
  const options: ResponseAiOption[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) continue;
    const candidate = entry as Record<string, unknown>;
    const title = candidate["title"];
    const rationale = candidate["rationale"];
    const source = candidate["source"];
    if (!isNonEmptyString(title) || !isNonEmptyString(rationale)) continue;
    options.push({
      title: title.trim(),
      rationale: rationale.trim(),
      source: isNonEmptyString(source) ? source.trim() : "coach",
    });
  }
  return options;
}

function validateArguments(value: unknown): ResponseAiArgument[] {
  if (!Array.isArray(value)) return [];
  const args: ResponseAiArgument[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) continue;
    const candidate = entry as Record<string, unknown>;
    const argument = candidate["argument"];
    if (!isNonEmptyString(argument)) continue;
    const excerpt = candidate["excerpt"];
    args.push({
      argument: argument.trim(),
      excerpt: isNonEmptyString(excerpt) ? excerpt.trim() : "",
      responses: validateOptions(candidate["responses"]),
      offcases: validateOptions(candidate["offcases"]),
    });
  }
  return args;
}

function validateResult(value: unknown): ResponseAiResult | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Record<string, unknown>;
  const summary = candidate["summary"];
  if (!isNonEmptyString(summary)) return null;
  if (!("arguments" in candidate)) return null;
  return {
    summary: summary.trim(),
    arguments: validateArguments(candidate["arguments"]),
  };
}

function extractFirstJsonObject(raw: string): string | null {
  const match = raw.match(/\{[\s\S]*\}/);
  return match ? match[0] : null;
}

/**
 * Tolerantly parses a model reply into a `ResponseAiResult`.
 * Returns `null` when the reply is empty, not JSON, or missing required fields.
 */
export function parseResponseAiResponse(raw: string): ResponseAiResult | null {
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

/**
 * Ranks caselist hits by score then frequency, capping at `limit`.
 * Pure helper shared by the API and client-side tests.
 */
export function rankResponseAiHits(
  hits: readonly ResponseAiCaselistHit[],
  limit = 10,
): ResponseAiCaselistHit[] {
  return [...hits]
    .sort((a, b) => b.score - a.score || b.count - a.count || a.title.localeCompare(b.title))
    .slice(0, Math.max(0, limit));
}

/**
 * Merges duplicate titles (case-insensitive), summing counts and keeping the
 * best score / richest metadata.
 */
export function mergeResponseAiHits(hits: readonly ResponseAiCaselistHit[]): ResponseAiCaselistHit[] {
  const byKey = new Map<string, ResponseAiCaselistHit>();
  for (const hit of hits) {
    const key = `${hit.kind}:${hit.title.trim().toLowerCase()}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...hit, title: hit.title.trim(), count: Math.max(1, hit.count) });
      continue;
    }
    byKey.set(key, {
      ...existing,
      score: Math.max(existing.score, hit.score),
      count: existing.count + Math.max(1, hit.count),
      school: existing.school || hit.school,
      team: existing.team || hit.team,
      similarAff: existing.similarAff || hit.similarAff,
      detail: existing.detail || hit.detail,
    });
  }
  return [...byKey.values()];
}

// --- Back-compat aliases while the sidebar button file still imports the old names ---

/** @deprecated Use {@link DEFAULT_RESPONSE_AI_PROMPT}. */
export const DEFAULT_SPEECH_FALLACY_PROMPT = DEFAULT_RESPONSE_AI_PROMPT;
/** @deprecated Use {@link MAX_RESPONSE_AI_SPEECH_CHARS}. */
export const MAX_SPEECH_FALLACY_CHARS = MAX_RESPONSE_AI_SPEECH_CHARS;
/** @deprecated Use {@link ResponseAiResult}. */
export type SpeechFallacyAnalysisResult = ResponseAiResult;
/** @deprecated Legacy flaw shape — Response AI no longer returns flaws. */
export type SpeechFallacyFlaw = {
  kind: string;
  excerpt: string;
  suggestion: string;
  warrantAnalysis: string;
};

/** @deprecated Use {@link buildResponseAiUserPrompt}. */
export function buildSpeechFallacyUserPrompt(speechName: string, speechText: string): string {
  return buildResponseAiUserPrompt({ speechName, speechText });
}

/** @deprecated Use {@link parseResponseAiResponse}. */
export function parseSpeechFallacyAiResponse(raw: string): ResponseAiResult | null {
  return parseResponseAiResponse(raw);
}
