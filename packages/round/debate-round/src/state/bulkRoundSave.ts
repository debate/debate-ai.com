/**
 * @fileoverview Bulk cloud-save helpers — TODO.md idea #17. Started by
 * closing the "No bulk 'save all my rounds' action" Known gap
 * `packages/platform/debate-help-docs/content/docs/features/rounds#round-cloud-save.mdx` recorded (each round could only be
 * pushed to the account one at a time via its own cloud icon), then
 * extended to close that same doc's remaining gap: "a flow with no round
 * referencing it still has no bulk path — only its own per-flow cloud
 * icon." Pure flow-collection logic shared by `FlowHistoryDialog`'s "Save
 * all rounds" and "Save flows not in a round" actions, kept
 * framework/fetch-free so it's unit-testable without mocking `fetch`,
 * mirroring `state/savedFlows.ts`/`state/savedRounds.ts`'s split.
 *
 * @module state/bulkRoundSave
 */

import type { Flow, Round } from "../types/flow";

/**
 * Collects the deduplicated set of locally-available flows referenced by
 * any of the given rounds, in first-referencing-round order. Saving a
 * round to the account cascade-saves each flow it references (see
 * `packages/platform/debate-help-docs/content/docs/features/rounds#round-cloud-save.mdx`); when saving *every* round in one
 * bulk action, a flow shared by more than one round (or a round that lists
 * the same flow id twice) would otherwise be PUT to `/api/flows` once per
 * round that references it — this collapses that down to exactly one save
 * per flow regardless of how many rounds reference it. A `flowIds` entry
 * with no matching local `Flow` (already-deleted, or never loaded) is
 * silently skipped, same as the per-round save path.
 */
export function collectFlowsForRounds(rounds: Round[], flows: Flow[]): Flow[] {
  const flowsById = new Map(flows.map((flow) => [flow.id, flow]));
  const seen = new Set<number>();
  const result: Flow[] = [];

  for (const round of rounds) {
    for (const flowId of round.flowIds) {
      if (seen.has(flowId)) continue;
      const flow = flowsById.get(flowId);
      if (!flow) continue;
      seen.add(flowId);
      result.push(flow);
    }
  }

  return result;
}

/**
 * Collects every locally-available flow that no round references — the
 * flows "Save all rounds" (via `collectFlowsForRounds`, above) never
 * reaches, since a round only cascade-saves the flows its own `flowIds`
 * lists. Preserves `flows`' own order. A flow id referenced by some round
 * but with no matching local `Flow` doesn't affect the result either way.
 */
export function collectUnreferencedFlows(rounds: Round[], flows: Flow[]): Flow[] {
  const referencedFlowIds = new Set<number>();
  for (const round of rounds) {
    for (const flowId of round.flowIds) {
      referencedFlowIds.add(flowId);
    }
  }

  return flows.filter((flow) => !referencedFlowIds.has(flow.id));
}

/**
 * Maps each flow id referenced by any round's `flowIds` to the first such
 * round (by `rounds` order). Saving a round cascade-saves each flow it
 * references (see `packages/platform/debate-help-docs/content/docs/features/rounds#round-cloud-save.mdx`); this lets the
 * "Saved to account" tab's flow list badge a cascade-saved flow with the
 * round that saved it, distinguishing it from a flow saved on its own via
 * its individual cloud icon. A flow id referenced by more than one round
 * attributes to whichever round comes first.
 */
export function mapFlowsToReferencingRound(rounds: Round[]): Map<number, Round> {
  const result = new Map<number, Round>();
  for (const round of rounds) {
    for (const flowId of round.flowIds) {
      if (!result.has(flowId)) {
        result.set(flowId, round);
      }
    }
  }
  return result;
}

/**
 * Deterministic, non-cryptographic content fingerprint (djb2 over the JSON
 * encoding) used to detect whether a flow/round has changed since it was
 * last successfully saved — see `filterDirtyFlows`/`filterDirtyRounds`
 * below and #810. This is the exact JSON `saveFlowToAccount`/
 * `saveRoundToAccount` PUT as the item's body, so an unchanged hash means
 * an unchanged payload. A hash collision would only cause a changed item
 * to be skipped for one bulk-save pass — the per-item cloud icon still
 * always saves regardless — so a 32-bit hash is more than adequate here.
 */
function hashJsonContent(value: unknown): string {
  const json = JSON.stringify(value);
  let hash = 5381;
  for (let i = 0; i < json.length; i++) {
    hash = (hash * 33) ^ json.charCodeAt(i);
  }
  return (hash >>> 0).toString(36);
}

/** Content fingerprint of a `Flow`, as it would be PUT to `/api/flows/[clientId]`. */
export function hashFlowContent(flow: Flow): string {
  return hashJsonContent(flow);
}

/** Content fingerprint of a `Round`, as it would be PUT to `/api/rounds/[clientId]`. */
export function hashRoundContent(round: Round): string {
  return hashJsonContent(round);
}

/**
 * Filters `flows` down to those whose content has changed since the last
 * time each was successfully saved to the account, per `lastSavedHashes`
 * (a flow id -> `hashFlowContent` result map, populated by the caller after
 * each successful save). A flow with no entry — never yet saved this
 * session — is always considered dirty. Used by `FlowHistoryDialog`'s bulk
 * save actions to skip re-PUTting a flow whose cloud copy is already
 * current (#810); the per-item cloud icon intentionally bypasses this and
 * always saves, since that's an explicit user action.
 */
export function filterDirtyFlows(flows: Flow[], lastSavedHashes: Record<number, string>): Flow[] {
  return flows.filter((flow) => lastSavedHashes[flow.id] !== hashFlowContent(flow));
}

/** Same as `filterDirtyFlows`, for rounds — see that function's docs. */
export function filterDirtyRounds(rounds: Round[], lastSavedHashes: Record<number, string>): Round[] {
  return rounds.filter((round) => lastSavedHashes[round.id] !== hashRoundContent(round));
}

/** Outcome of one item's save within a bulk-save pass (a round or a flow), keyed by its local `id`. */
export type BulkSaveOutcome = "saved" | "error";

/** Summarizes a bulk-save pass's per-item outcomes into counts for a status message. */
export function summarizeBulkSaveOutcomes(outcomes: Record<number, BulkSaveOutcome>): {
  savedCount: number;
  errorCount: number;
} {
  const values = Object.values(outcomes);
  return {
    savedCount: values.filter((outcome) => outcome === "saved").length,
    errorCount: values.filter((outcome) => outcome === "error").length,
  };
}
