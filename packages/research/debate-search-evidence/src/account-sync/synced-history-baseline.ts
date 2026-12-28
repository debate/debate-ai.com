/**
 * @fileoverview Lets a write-once history (records made once and never edited,
 * like AI judge decisions) tell a record deleted on another device from one
 * saved here that never reached the account.
 *
 * Built on the per-account id baseline in `synced-id-baseline.ts`: a local
 * record the account held at this browser's last merge, and no longer holds,
 * was deleted elsewhere. Only for write-once histories. A record that can be
 * edited needs more care, or an edit that failed to save would be dropped.
 *
 * @module account-sync/synced-history-baseline
 */

import { readSyncedIdBaseline, SYNCED_ID_BASELINE_KEY, writeSyncedIdBaseline } from "./synced-id-baseline";

/** One page load's merge, started before the account is asked. */
export interface SyncedHistoryMerge {
  /**
   * Compares this browser's ids with the account's answer, and remembers the
   * account's ids for the next merge.
   *
   * @param accountId Whose list it is, or `null` when the answer didn't say:
   *   then nothing counts as deleted and nothing is remembered.
   * @returns The local ids deleted on another device, to drop rather than push.
   */
  settle(accountId: string | null, localIds: Iterable<string>, accountIds: Iterable<string>): Set<string>;
}

export interface SyncedHistoryBaseline {
  /** Call before requesting the account's list. */
  startMerge(): SyncedHistoryMerge;
  /** Call when `id` has been saved to the account this page load merged with. */
  saved(id: string): void;
}

/** Creates the baseline kept under `collectionKey` in the shared store. */
export function createSyncedHistoryBaseline(collectionKey: string): SyncedHistoryBaseline {
  let mergedAccountId: string | null = null;

  return {
    startMerge: () => {
      // Taken now, not when the answer arrives: a record another tab saves in
      // between joins the baseline but isn't in the answer, and would look deleted.
      let before: string | null = null;
      try {
        before = localStorage.getItem(SYNCED_ID_BASELINE_KEY);
      } catch {
        // Storage is out of reach: no baseline, so nothing is taken for a delete.
      }
      return {
        settle: (accountId, localIds, accountIds) => {
          mergedAccountId = accountId;
          if (!accountId) return new Set();
          const held = readSyncedIdBaseline(accountId, collectionKey, { getItem: () => before });
          const inAccount = new Set(accountIds);
          writeSyncedIdBaseline(accountId, collectionKey, inAccount);
          return new Set([...localIds].filter((id) => held?.has(id) && !inAccount.has(id)));
        },
      };
    },
    saved: (id) => {
      if (!mergedAccountId) return;
      // Null when another tab has since merged a different account: leave that one alone.
      const held = readSyncedIdBaseline(mergedAccountId, collectionKey);
      if (held) writeSyncedIdBaseline(mergedAccountId, collectionKey, held.add(id));
    },
  };
}
