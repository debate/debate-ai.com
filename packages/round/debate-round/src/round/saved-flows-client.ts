/**
 * @fileoverview Network calls for the flow cloud save D1 sync (TODO.md idea
 * #17, follow-up (3), "flows" half). Kept separate from
 * `state/savedFlows.ts`'s pure validation/derivation helpers so those stay
 * unit-testable without mocking `fetch`, mirroring
 * `round/user-settings-client.ts`'s split.
 *
 * Talks to `apps/debate-ai.com`'s `/api/flows` routes, which require an
 * authenticated session — the read calls (`listSavedFlows`,
 * `fetchSavedFlow`) resolve to `null` (rather than throwing) on a `401`,
 * letting the caller fall back to "sign in to sync" UI instead of showing
 * an error. The write calls (`saveFlowToAccount`, `deleteSavedFlow`) throw
 * on failure since the caller already has the flow in local state either
 * way — a failed cloud sync is reported but never blocks local editing.
 *
 * @module round/saved-flows-client
 */

import type { Flow } from "../types/flow";
import type { SavedFlowSummary } from "../state/savedFlows";
import { noteFlowAccount } from "../state/flowAccountStatus";
import { putJson } from "./keepalive-put";

/** Result of a `saveFlowToAccount` call: either it saved, or it hit a conflict (see `hasFlowSaveConflict`). */
export type SaveFlowResult =
  | { conflict: false; summary: SavedFlowSummary }
  | { conflict: true; current: SavedFlowSummary };

/** A saved-flow request the server answered with an error, carrying its HTTP `status`. A request with no answer rejects with `fetch`'s own error instead. */
export class SavedFlowRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "SavedFlowRequestError";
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
 * Lists the current user's saved flows (summaries only). Returns `null` when signed out (a `401` response).
 * Notes the account that answered (`noteFlowAccount`), which decides whose removals the saved markers use.
 */
export async function listSavedFlows(endpoint = "/api/flows"): Promise<SavedFlowSummary[] | null> {
  const res = await fetch(endpoint);
  if (res.status === 401) return null;
  if (!res.ok) {
    throw new SavedFlowRequestError(await readErrorMessage(res, "Failed to load your saved flows."), res.status);
  }
  noteFlowAccount(res.headers.get("X-Account-Id"));
  return (await res.json()) as SavedFlowSummary[];
}

/** Fetches the full saved `Flow` for a given `clientId`. Returns `null` when signed out or not found. */
export async function fetchSavedFlow(clientId: number, endpoint = "/api/flows"): Promise<Flow | null> {
  const res = await fetch(`${endpoint}/${clientId}`);
  if (res.status === 401 || res.status === 404) return null;
  if (!res.ok) {
    throw new SavedFlowRequestError(await readErrorMessage(res, "Failed to load this saved flow."), res.status);
  }
  return (await res.json()) as Flow;
}

/**
 * Saves (upserts, keyed by `flow.id`) a flow to the current user's account.
 * `baseUpdatedAt` should be the `updatedAt` of the last saved version the
 * caller knows about (`null`/omitted if it has no idea one exists); a
 * mismatch against what's actually saved resolves to `{ conflict: true }`
 * rather than overwriting it, unless `force` is set. With `requireExisting` a
 * flow no longer in the account is refused (status 410) rather than put back.
 * `keepalive` lets the request finish after the page closes (`putJson`).
 * Throws on any other
 * failure, `401` included (a `SavedFlowRequestError` when the server answered).
 */
export async function saveFlowToAccount(
  flow: Flow,
  opts: { baseUpdatedAt?: string | null; force?: boolean; requireExisting?: boolean; keepalive?: boolean } = {},
  endpoint = "/api/flows",
): Promise<SaveFlowResult> {
  const res = await putJson(
    `${endpoint}/${flow.id}`,
    {
      flow,
      baseUpdatedAt: opts.baseUpdatedAt ?? null,
      force: opts.force ?? false,
      ...(opts.requireExisting ? { requireExisting: true } : {}),
    },
    opts.keepalive,
  );
  if (res.status === 409) {
    const payload = (await res.json()) as { current: SavedFlowSummary };
    return { conflict: true, current: payload.current };
  }
  if (!res.ok) {
    throw new SavedFlowRequestError(await readErrorMessage(res, "Failed to save this flow to your account."), res.status);
  }
  return { conflict: false, summary: (await res.json()) as SavedFlowSummary };
}

/** Deletes a saved flow from the current user's account. Throws on failure, `401` included. */
export async function deleteSavedFlow(clientId: number, endpoint = "/api/flows"): Promise<void> {
  const res = await fetch(`${endpoint}/${clientId}`, { method: "DELETE" });
  if (!res.ok) {
    throw new SavedFlowRequestError(await readErrorMessage(res, "Failed to remove this saved flow."), res.status);
  }
}
