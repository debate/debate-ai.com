/**
 * @fileoverview Deep links to one saved Pasted-speech verdict
 * (`state/speechJudgeDecisions.ts`, synced to the account as the
 * `speechJudgeDecisions` tool-record collection). Free of browser access, so
 * the app's server-side saved-data list can import it.
 *
 * The verdicts are listed under **Saved verdicts** in the "Judge pasted
 * speeches" section (`panels/SpeechJudgeSection.tsx`) of the AI Judge
 * Decision page, which outlines, expands and scrolls to the linked one.
 *
 * @module state/speechJudgeVerdictLinks
 */

/** The AI Judge Decision page, where `SpeechJudgeSection` lists saved verdicts. */
export const SPEECH_JUDGE_VERDICTS_PAGE_HREF = "/practice/judge-decision";

/**
 * Query param naming one saved verdict (its `id`). Not `decision` (a
 * paradigm-based judge decision on the same page) or `roundId` (the round
 * the form fills in).
 */
export const SPEECH_JUDGE_VERDICT_LINK_PARAM = "verdict";

/** Longest verdict id a link carries — the same cap as the other saved-record links. */
export const SPEECH_JUDGE_VERDICT_LINK_ID_MAX = 200;

/**
 * A usable verdict id from an untrusted value: a string, trimmed, non-blank,
 * at most {@link SPEECH_JUDGE_VERDICT_LINK_ID_MAX} characters and free of
 * control characters; otherwise `null`.
 */
export function parseSpeechJudgeVerdictLinkId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  if (!id || id.length > SPEECH_JUDGE_VERDICT_LINK_ID_MAX || hasControlCharacter(id)) return null;
  return id;
}

function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Deep link to one saved verdict: `/practice/judge-decision?verdict=<id>`.
 * The account keeps a verdict as a `saved_tool_records` row whose
 * `client_id` is its `id`, so Settings → Saved data → **Pasted-speech
 * verdicts** → **Manage** can link a row straight to it on any device.
 */
export function buildSpeechJudgeVerdictOpenHref(id: string): string {
  return `${SPEECH_JUDGE_VERDICTS_PAGE_HREF}?${SPEECH_JUDGE_VERDICT_LINK_PARAM}=${encodeURIComponent(id)}`;
}
