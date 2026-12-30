/**
 * @fileoverview Network calls for the round cloud save D1 sync (TODO.md idea
 * #17, follow-up (3)/(b), "rounds" half). Kept separate from
 * `state/savedRounds.ts`'s pure validation/derivation helpers so those stay
 * unit-testable without mocking `fetch`, mirroring
 * `round/saved-flows-client.ts`'s split.
 *
 * Talks to `apps/debate-ai.com`'s `/api/rounds` routes, which require an
 * authenticated session — the read calls (`listSavedRounds`,
 * `fetchSavedRound`) resolve to `null` (rather than throwing) on a `401`,
 * letting the caller fall back to "sign in to sync" UI instead of showing
 * an error. The write calls (`saveRoundToAccount`, `deleteSavedRound`) throw
 * on failure since the caller already has the round in local state either
 * way — a failed cloud sync is reported but never blocks local editing.
 * `saveRoundToAccount` resolves to a conflict result rather than throwing
 * on a 409 (see `hasRoundSaveConflict`), so an optimistic-concurrency
 * rejection can be surfaced as its own UI state instead of a generic error.
 *
 * @module round/saved-rounds-client
 */

import type { Round } from "../types/flow";
import type { DeleteSavedRoundResult, SavedRoundSummary } from "../state/savedRounds";
import { noteFlowAccount } from "../state/flowAccountStatus";
import { putJson } from "./keepalive-put";

/** Result of a `saveRoundToAccount` call: either it saved, or it hit a conflict (see `hasRoundSaveConflict`). */
export type SaveRoundResult =
  | { conflict: false; summary: SavedRoundSummary }
  | { conflict: true; current: SavedRoundSummary };

/** A saved-round request the server answered with an error, carrying its HTTP `status`. A request with no answer rejects with `fetch`'s own error instead. */
export class SavedRoundRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "SavedRoundRequestError";
    this.status = status;
  }
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const payload = (await res.json()) as { error?: string };
    return payload?.error ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * Lists the current user's saved rounds (summaries only). Returns `null` when signed out (a `401` response).
 * Notes the account that answered (`noteFlowAccount`), which decides whose removals the saved markers use.
 */
export async function listSavedRounds(endpoint = "/api/rounds"): Promise<SavedRoundSummary[] | null> {
  const res = await fetch(endpoint);
  if (res.status === 401) return null;
  if (!res.ok) {
    throw new SavedRoundRequestError(await readErrorMessage(res, "Failed to load your saved rounds."), res.status);
  }
  noteFlowAccount(res.headers.get("X-Account-Id"));
  return (await res.json()) as SavedRoundSummary[];
}

/**
 * Lists the current user's saved rounds whose `flowIds` include `flowId`
 * (`GET /api/rounds?usingFlow=`), newest first, so removing that saved flow
 * can say which saved rounds would lose it. Resolves to `null` when signed
 * out (a `401`); throws on any other failure.
 */
export async function listSavedRoundsUsingFlow(
  flowId: number,
  endpoint = "/api/rounds",
): Promise<SavedRoundSummary[] | null> {
  const res = await fetch(`${endpoint}?usingFlow=${encodeURIComponent(String(flowId))}`);
  if (res.status === 401) return null;
  if (!res.ok) {
    throw new SavedRoundRequestError(await readErrorMessage(res, "Failed to check which saved rounds use this flow."), res.status);
  }
  const payload: unknown = await res.json();
  if (!Array.isArray(payload)) return [];
  return payload.filter(
    (item): item is SavedRoundSummary =>
      typeof item === "object" &&
      item !== null &&
      Number.isInteger((item as SavedRoundSummary).clientId) &&
      typeof (item as SavedRoundSummary).label === "string",
  );
}

/** Fetches the full saved `Round` for a given `clientId`. Returns `null` when signed out or not found. */
export async function fetchSavedRound(clientId: number, endpoint = "/api/rounds"): Promise<Round | null> {
  const res = await fetch(`${endpoint}/${clientId}`);
  if (res.status === 401 || res.status === 404) return null;
  if (!res.ok) {
    throw new SavedRoundRequestError(await readErrorMessage(res, "Failed to load this saved round."), res.status);
  }
  return (await res.json()) as Round;
}

/**
 * Saves (upserts, keyed by `round.id`) a round to the current user's account.
 * `baseUpdatedAt` should be the `updatedAt` of the last saved version the
 * caller knows about (`null`/omitted if it has no idea one exists); a
 * mismatch against what's actually saved resolves to `{ conflict: true }`
 * rather than overwriting it, unless `force` is set. With `requireExisting` a
 * round no longer in the account is refused (status 410) rather than put back.
 * `keepalive` lets the request finish after the page closes (`putJson`).
 * Throws on any other
 * failure, `401` included (a `SavedRoundRequestError` when the server answered).
 */
export async function saveRoundToAccount(
  round: Round,
  opts: { baseUpdatedAt?: string | null; force?: boolean; requireExisting?: boolean; keepalive?: boolean } = {},
  endpoint = "/api/rounds",
): Promise<SaveRoundResult> {
  const res = await putJson(
    `${endpoint}/${round.id}`,
    {
      round,
      baseUpdatedAt: opts.baseUpdatedAt ?? null,
      force: opts.force ?? false,
      ...(opts.requireExisting ? { requireExisting: true } : {}),
    },
    opts.keepalive,
  );
  if (res.status === 409) {
    const payload = (await res.json()) as { current: SavedRoundSummary };
    return { conflict: true, current: payload.current };
  }
  if (!res.ok) {
    throw new SavedRoundRequestError(await readErrorMessage(res, "Failed to save this round to your account."), res.status);
  }
  return { conflict: false, summary: (await res.json()) as SavedRoundSummary };
}

/**
 * Deletes a saved round from the current user's account. With
 * `{ withFlows: true }` the route also removes the round's saved flows that
 * no other saved round uses, and the result says which. A plain delete (or
 * an older server that ignores `withFlows`) resolves to an empty result.
 * Throws on failure, `401` included.
 */
export async function deleteSavedRound(
  clientId: number,
  endpoint = "/api/rounds",
  opts: { withFlows?: boolean } = {},
): Promise<DeleteSavedRoundResult> {
  const url = opts.withFlows ? `${endpoint}/${clientId}?withFlows=1` : `${endpoint}/${clientId}`;
  const res = await fetch(url, { method: "DELETE" });
  if (!res.ok) {
    throw new SavedRoundRequestError(await readErrorMessage(res, "Failed to remove this saved round."), res.status);
  }
  let payload: Partial<DeleteSavedRoundResult> = {};
  try {
    payload = ((await res.json()) ?? {}) as Partial<DeleteSavedRoundResult>;
  } catch {
    // A delete that answered without a JSON body still succeeded.
  }
  const ids = (value: unknown): number[] =>
    Array.isArray(value) ? value.filter((id): id is number => Number.isInteger(id)) : [];
  return {
    removedFlowIds: ids(payload.removedFlowIds),
    keptFlowIds: ids(payload.keptFlowIds),
    flowsUnreadable: payload.flowsUnreadable === true,
  };
}
