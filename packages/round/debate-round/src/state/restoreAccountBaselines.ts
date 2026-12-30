/**
 * @fileoverview Restores the "Saved to account" markers after a reload without
 * waiting for the Flow History "Saved to account" tab to be opened. Auto-save
 * depends on it too: by default it only saves items known to be in the account.
 *
 * `restoreAccountBaselinesOnce` fetches the account's flow and round lists and
 * hands them to `restoreFlowAccountBaselines`, which only adopts a persisted
 * baseline when the account reports the same `updatedAt`. An item with another
 * `updatedAt` is read in full if this browser sent a save it never got an
 * answer to (the page closed first, say): when the account's copy is that save,
 * it becomes the baseline. It succeeds at most
 * once per page session (concurrent callers share one request).
 *
 * `keepRestoringAccountBaselines` repeats it until the account has answered, so
 * a connection that was down when the app opened doesn't leave auto-save
 * skipping every flow for the rest of the visit.
 *
 * @module state/restoreAccountBaselines
 */

import { fetchSavedFlow, listSavedFlows } from "../round/saved-flows-client";
import { fetchSavedRound, listSavedRounds } from "../round/saved-rounds-client";
import type { Flow, Round } from "../types/flow";
import { AUTO_SAVE_MAX_RETRY_MS, AUTO_SAVE_RETRY_MS, isTransientFailure } from "./accountAutoSave";
import {
  adoptUnansweredFlowSave,
  adoptUnansweredRoundSave,
  findUnansweredSaves,
  restoreFlowAccountBaselines,
  type AccountSaveSummary,
} from "./flowAccountStatus";

/** The account calls; each resolves to `null` when signed out, a fetch also when the item is gone. */
export interface BaselineListSources {
  listFlows: () => Promise<readonly AccountSaveSummary[] | null>;
  listRounds: () => Promise<readonly AccountSaveSummary[] | null>;
  fetchFlow?: (clientId: number) => Promise<Flow | null>;
  fetchRound?: (clientId: number) => Promise<Round | null>;
}

/**
 * How an attempt ended. `"unreachable"`: a list failed for a passing reason, so
 * trying again can help. `"unavailable"`: signed out, or refused for good.
 */
export type RestoreBaselinesResult = "restored" | "unreachable" | "unavailable";

const defaultSources: BaselineListSources = {
  listFlows: () => listSavedFlows(),
  listRounds: () => listSavedRounds(),
};

/** Adopts the listed items that turn out to be this browser's own unanswered saves. Resolves to the reads that failed. */
async function adoptUnansweredSaves(
  flows: readonly AccountSaveSummary[],
  rounds: readonly AccountSaveSummary[],
  { fetchFlow = fetchSavedFlow, fetchRound = fetchSavedRound }: BaselineListSources,
): Promise<PromiseRejectedResult[]> {
  const reads = await Promise.allSettled([
    ...findUnansweredSaves("flows", flows).map(async ({ clientId, updatedAt }) => {
      const copy = await fetchFlow(clientId);
      if (copy) adoptUnansweredFlowSave(copy, updatedAt);
    }),
    ...findUnansweredSaves("rounds", rounds).map(async ({ clientId, updatedAt }) => {
      const copy = await fetchRound(clientId);
      if (copy) adoptUnansweredRoundSave(copy, updatedAt);
    }),
  ]);
  return reads.filter((read) => read.status === "rejected");
}

let inflight: Promise<RestoreBaselinesResult> | null = null;

async function restore(sources: BaselineListSources): Promise<RestoreBaselinesResult> {
  const [flows, rounds] = await Promise.allSettled([sources.listFlows(), sources.listRounds()]);
  // One list failing doesn't waste the other's answer.
  const listedFlows = flows.status === "fulfilled" ? (flows.value ?? []) : [];
  const listedRounds = rounds.status === "fulfilled" ? (rounds.value ?? []) : [];
  restoreFlowAccountBaselines(listedFlows, listedRounds);
  const failures = [
    ...[flows, rounds].filter((result) => result.status === "rejected"),
    ...(await adoptUnansweredSaves(listedFlows, listedRounds, sources)),
  ];
  if (failures.some((result) => isTransientFailure(result.reason))) return "unreachable";
  const signedOut = [flows, rounds].some((result) => result.status === "fulfilled" && result.value === null);
  return failures.length > 0 || signedOut ? "unavailable" : "restored";
}

/**
 * Restores persisted baselines against the account's lists, once per session.
 * Never rejects. Anything but `"restored"` is not remembered as done, so a
 * later call (e.g. after signing in) tries again.
 */
export function restoreAccountBaselinesOnce(
  sources: BaselineListSources = defaultSources,
): Promise<RestoreBaselinesResult> {
  if (inflight) return inflight;
  const attempt = restore(sources).then((result) => {
    if (result !== "restored" && inflight === attempt) inflight = null;
    return result;
  });
  inflight = attempt;
  return attempt;
}

/**
 * Restores the baselines, trying again while the account can't be reached: after
 * 15 seconds, doubling to 5 minutes, and at once when the browser is back
 * online. Stops by itself on any other result.
 *
 * @returns Stops trying.
 */
export function keepRestoringAccountBaselines(sources: BaselineListSources = defaultSources): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let retryDelayMs = AUTO_SAVE_RETRY_MS;
  let stopped = false;

  const stop = () => {
    stopped = true;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    window.removeEventListener("online", onOnline);
  };

  const attempt = async () => {
    const result = await restoreAccountBaselinesOnce(sources);
    if (stopped) return;
    if (result !== "unreachable") {
      stop();
      return;
    }
    // `online` can start an attempt while another is under way; one timer is enough.
    if (timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      void attempt();
    }, retryDelayMs);
    retryDelayMs = Math.min(retryDelayMs * 2, AUTO_SAVE_MAX_RETRY_MS);
  };

  function onOnline() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    retryDelayMs = AUTO_SAVE_RETRY_MS;
    void attempt();
  }

  window.addEventListener("online", onOnline);
  void attempt();
  return stop;
}

/** Clears the once-per-session guard (tests, and sign-out). */
export function resetRestoreAccountBaselines(): void {
  inflight = null;
}
