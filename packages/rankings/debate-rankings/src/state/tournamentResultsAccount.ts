/**
 * @fileoverview Keeps this browser's tournament results (`tournamentResults.ts`)
 * in step with the account's `saved_tournament_results`.
 *
 * `load()` joins the two. It reads this browser's results when the account
 * answers, not when it was asked, so one logged or removed in between counts:
 *
 * - A result removed here waits in a delete queue, kept in `localStorage`,
 *   until the account confirms. A load never brings it back, and sends the
 *   removal again.
 * - A result the account held at this browser's last load, and lacks now, was
 *   removed on another device or in Settings. It is dropped here too. One the
 *   account never held is uploaded.
 *
 * Results are logged or removed, never edited, which is what makes comparing
 * ids enough (see `synced-history-baseline.ts`).
 *
 * @module state/tournamentResultsAccount
 */

import {
  createAccountDeleteQueue,
  type AccountDeleteFailures,
} from "@debate-ai/research-evidence/src/account-sync/account-delete-queue";
import { createSyncedHistoryBaseline } from "@debate-ai/research-evidence/src/account-sync/synced-history-baseline";
import { lastSyncedAccountId } from "@debate-ai/research-evidence/src/account-sync/synced-id-baseline";
import { isValidTournamentResultRecord } from "./savedTournamentResults";
import {
  deleteSavedTournamentResultFromAccount,
  loadSavedTournamentResults,
  saveTournamentResultToAccount,
} from "./tournament-results-client";
import {
  deleteTournamentResult,
  listTournamentResults,
  mergeTournamentResults,
  replaceTournamentResults,
  type TournamentResultRecord,
} from "./tournamentResults";

/** `localStorage` key for the removed results the account hasn't confirmed removing yet. */
export const PENDING_TOURNAMENT_RESULT_DELETES_KEY = "tournamentResults:pendingAccountDeletes";

/** What a load found. `unsent` holds the results only this browser has, to pass to `upload`. */
export type TournamentResultsLoad =
  | { state: "signed-in"; unsent: TournamentResultRecord[] }
  | { state: "signed-out" | "error" };

export interface TournamentResultsAccount {
  /**
   * Asks the account for its results and joins them into this browser's.
   * Resolves to `null`, changing nothing, when `cancel` or a later `load` overtook it.
   */
  load(): Promise<TournamentResultsLoad | null>;
  /** Drops the answer of a load still running. */
  cancel(): void;
  /** Saves results to the account, if a load found someone signed in. Resolves to how many failed. */
  upload(records: readonly TournamentResultRecord[]): Promise<number>;
  /** Removes a result here, and from the account now or as soon as that is possible. */
  remove(id: string): void;
  /** Removals the account hasn't taken, for `AccountDeleteFailuresNotice`. */
  readonly deleteFailures: AccountDeleteFailures;
  /** Calls `listener` when retrying a removal needs another `load`. Returns the unsubscribe function. */
  onReload(listener: () => void): () => void;
}

function idsOf(records: readonly unknown[]): string[] {
  return records.map((record) => (record as { id?: unknown } | null)?.id).filter((id) => typeof id === "string");
}

/** Creates the account side of the results log, for one page. */
export function createTournamentResultsAccount(endpoint = "/api/tournament-results"): TournamentResultsAccount {
  const deletes = createAccountDeleteQueue(
    PENDING_TOURNAMENT_RESULT_DELETES_KEY,
    (id) => deleteSavedTournamentResultFromAccount(id, endpoint),
    lastSyncedAccountId,
  );
  const baseline = createSyncedHistoryBaseline("tournamentResults");
  /** Results removed on this page, so an upload that was already under way can be undone. */
  const removed = new Set<string>();
  let signedIn = false;
  let latestLoad = 0;

  const join = (saved: readonly TournamentResultRecord[], accountId: string | null, merge: ReturnType<typeof baseline.startMerge>) => {
    signedIn = true;
    const readable = saved.filter(isValidTournamentResultRecord);
    const kept = deletes.applyToMerge(readable, (record) => record.id, { accountId });
    // This account is removing these, so a copy still here (from someone else's account on this browser) mustn't go back up.
    const keptIds = new Set(idsOf(kept));
    const dropped = new Set(accountId ? idsOf(readable).filter((id) => !keptIds.has(id)) : []);
    const local = listTournamentResults();
    // Every id the account lists, readable or not: one it holds in a bad copy wasn't removed.
    for (const id of merge.settle(accountId, idsOf(local), idsOf(saved))) dropped.add(id);

    const { merged, localOnly, accountOnly } = mergeTournamentResults(
      local.filter((record) => !dropped.has(record.id)),
      kept,
    );
    if (accountOnly.length > 0 || dropped.size > 0) replaceTournamentResults(merged);
    return localOnly;
  };

  return {
    load: async () => {
      const thisLoad = ++latestLoad;
      const merge = baseline.startMerge();
      try {
        const answer = await loadSavedTournamentResults(endpoint);
        if (thisLoad !== latestLoad) return null;
        if (answer === null) {
          deletes.markSignedOut();
          return { state: "signed-out" };
        }
        return { state: "signed-in", unsent: join(answer.results, answer.accountId, merge) };
      } catch {
        if (thisLoad !== latestLoad) return null;
        deletes.markLoadFailed();
        return { state: "error" };
      }
    },
    cancel: () => {
      latestLoad++;
    },
    upload: async (records) => {
      if (!signedIn) return 0;
      const uploads = await Promise.allSettled(
        records.map(async (record) => {
          await saveTournamentResultToAccount(record, endpoint);
          // Removed while it was being saved: the delete may have got there first.
          if (removed.has(record.id)) deletes.request([record.id]);
          else baseline.saved(record.id);
        }),
      );
      return uploads.filter((upload, i) => upload.status === "rejected" && !removed.has(records[i].id)).length;
    },
    remove: (id) => {
      removed.add(id);
      deleteTournamentResult(id);
      deletes.request([id]);
    },
    deleteFailures: deletes.failures,
    onReload: deletes.onReload,
  };
}
