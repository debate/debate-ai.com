/**
 * @fileoverview Network calls for the judge-decision-history D1 sync
 * (TODO.md idea #5's "(b) a decision history log per round instead of only
 * the latest result" follow-up). Kept separate from
 * `state/savedJudgeDecisions.ts`'s pure validation helpers so those stay
 * unit-testable without mocking `fetch`, mirroring
 * `round/word-count-rounds-client.ts`'s split.
 *
 * Talks to `apps/debate-ai.com`'s `/api/judge-decisions` routes, which
 * require an authenticated session — `loadSavedJudgeDecisions` resolves to
 * `null` (rather than throwing) on a `401`, letting the caller
 * (`hooks/useJudgeDecisions.ts`) fall back to local-storage-only history
 * instead of showing an error. The write calls
 * (`saveJudgeDecisionToAccount`, `deleteSavedJudgeDecisionFromAccount`)
 * throw on failure since the caller already has the decision in local
 * state either way — a failed cloud sync is reported but never blocks
 * local saving.
 *
 * @module round/judge-decisions-client
 */

import type { JudgeDecisionRecord } from "../state/judgeDecisions";

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const payload = (await res.json()) as { error?: string };
    return payload?.error ?? fallback;
  } catch {
    return fallback;
  }
}

/** The account's judge decisions, and whose account it is. */
export interface SavedJudgeDecisionsAnswer {
  decisions: JudgeDecisionRecord[];
  /** The account that answered, or `null` when the response didn't say (it leaves the id out of an incomplete list). */
  accountId: string | null;
}

/** Loads every judge decision synced to the current user's account, with that account's id. Returns `null` when signed out (a `401` response). */
export async function loadSavedJudgeDecisions(
  endpoint = "/api/judge-decisions",
): Promise<SavedJudgeDecisionsAnswer | null> {
  const res = await fetch(endpoint);
  if (res.status === 401) return null;
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, "Failed to load your synced judge decisions."));
  }
  return {
    decisions: (await res.json()) as JudgeDecisionRecord[],
    accountId: res.headers.get("X-Account-Id"),
  };
}

/** Lists every judge decision synced to the current user's account. Returns `null` when signed out (a `401` response). */
export async function listSavedJudgeDecisions(
  endpoint = "/api/judge-decisions",
): Promise<JudgeDecisionRecord[] | null> {
  return (await loadSavedJudgeDecisions(endpoint))?.decisions ?? null;
}

/** What a successful save answers. */
export interface SaveJudgeDecisionResult {
  /**
   * Ids the account deleted to keep the decision's round at
   * `MAX_JUDGE_DECISIONS_PER_ROUND` (oldest first). It can hold the saved
   * decision's own id when that decision is older than the round's 20 newest.
   * Empty when nothing was trimmed, or when an older server doesn't send it.
   */
  trimmedIds: string[];
}

/**
 * Reads `trimmedIds` from a save's response body: the non-blank string items
 * of an array, first copy of each. Anything else (no body, an older server's
 * `{ success: true }`, a malformed list) reads as nothing trimmed.
 */
export function readTrimmedJudgeDecisionIds(payload: unknown): string[] {
  const value = (payload as { trimmedIds?: unknown } | null)?.trimmedIds;
  if (!Array.isArray(value)) return [];
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item === "string" && item.trim() && !ids.includes(item)) ids.push(item);
  }
  return ids;
}

/**
 * Saves (upserts, keyed by `record.id`) a judge decision to the current
 * user's account and answers which of the round's decisions the account
 * trimmed to stay under the per-round cap. Throws on failure, `401` included.
 */
export async function saveJudgeDecisionToAccount(
  record: JudgeDecisionRecord,
  endpoint = "/api/judge-decisions",
): Promise<SaveJudgeDecisionResult> {
  const res = await fetch(`${endpoint}/${encodeURIComponent(record.id)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ record }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, "Failed to sync this judge decision to your account."));
  }
  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    // The save went through; an unreadable body just means nothing to trim here.
  }
  return { trimmedIds: readTrimmedJudgeDecisionIds(payload) };
}

/** Deletes a synced judge decision from the current user's account. Throws on failure, `401` included. */
export async function deleteSavedJudgeDecisionFromAccount(
  id: string,
  endpoint = "/api/judge-decisions",
): Promise<void> {
  const res = await fetch(`${endpoint}/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, "Failed to remove this synced judge decision."));
  }
}
