"use client";

/**
 * @fileoverview Account-synced strategy-recommendation history — the
 * "🧭 Scout-to-Strategy Workflow" bullet's "a history log of past strategy
 * recommendations per matchup" follow-up.
 *
 * Local-first, like `useJudgeDecisions`: `StrategyPanel` (the sole consumer
 * of `state/strategyRecommendations.ts`) keeps reading/writing
 * `localStorage` through this hook, which stays fully usable signed out. On
 * mount, a one-time account merge (deduped across instances via a
 * module-level `remoteMergePromise`, mirroring `useJudgeDecisions`)
 * reconciles local and remote history — merged by each recommendation's own
 * `id` (not `matchupId`, since many recommendations can share a matchup): a
 * remote recommendation with no local counterpart is adopted locally
 * (`adoptStrategyRecommendation`), and a local-only recommendation (saved
 * before this feature existed, or saved offline) is best-effort pushed up.
 *
 * `appendRecommendation` also enforces `state/strategyRecommendations.ts`'s
 * `MAX_STRATEGY_RECOMMENDATIONS_PER_MATCHUP` cap, best-effort deleting any
 * ids trimmed locally from the account too — mirrors
 * `useJudgeDecisions.ts#appendDecision`.
 *
 * Every deleted or trimmed id waits in `accountDeletes` (persisted in
 * `localStorage`) until the account confirms its `DELETE`: the merge doesn't
 * adopt it back and sends the delete again, so a delete made during the merge,
 * or one that failed, isn't undone by this or a later page load.
 *
 * Each waiting delete belongs to the account it was made on, so signing in to
 * another account on this browser neither sends nor forgets it.
 *
 * A recommendation deleted (or trimmed) on another device is dropped here
 * instead of being pushed back up. The ids the account held at this browser's
 * last merge are remembered per account (`account-sync/synced-id-baseline.ts`);
 * a local recommendation that was in the account then and is gone now was
 * deleted elsewhere. An id is remembered only while this browser's copy is
 * known to have reached the account, so an AI case choice that never got there
 * is pushed, not dropped.
 *
 * `setAiCaseChoice` updates an already-persisted recommendation in place
 * (unlike an append, this record's `id` is unchanged), then re-pushes the
 * whole updated record to the account when signed in — the account route is
 * a plain upsert-by-`id`, so this "just works" the same way a fresh append
 * does.
 *
 * Also subscribes to the browser's `storage` event via `flow/live-update.ts`'s
 * `isStrategyLiveUpdateStorageEvent`, preserving `StrategyPanel`'s prior
 * cross-tab live-update behavior (a recommendation built or cleared in
 * another same-origin tab refreshes this one) now that the panel reads
 * through this hook instead of `state/strategyRecommendations.ts` directly.
 *
 * @module hooks/useStrategyRecommendations
 */

import { useCallback, useEffect, useState } from "react";
import { createAccountDeleteQueue, type AccountDeleteFailures } from "@debate-ai/research-evidence/src/account-sync/account-delete-queue";
import {
  forgetSyncedId,
  lastSyncedAccountId,
  readSyncedIdBaseline,
  SYNCED_ID_BASELINE_KEY,
  writeSyncedIdBaseline,
} from "@debate-ai/research-evidence/src/account-sync/synced-id-baseline";
import {
  adoptStrategyRecommendation,
  appendStrategyRecommendation,
  buildStrategyRecommendationsPanelView,
  deleteStrategyRecommendation,
  deleteStrategyRecommendationsForMatchup,
  getStrategyRecommendation,
  listStrategyRecommendations,
  updateStrategyRecommendationAiCaseChoice,
  type StrategyRecommendationMatchupGroup,
  type StrategyRecommendationRecord,
} from "../state/strategyRecommendations";
import type { CaseChoiceAiResult } from "../round/case-choice-ai";
import {
  deleteSavedStrategyRecommendationFromAccount,
  loadSavedStrategyRecommendations,
  saveStrategyRecommendationToAccount,
} from "../round/strategy-recommendations-client";
import { isStrategyLiveUpdateStorageEvent } from "../flow/live-update";

/** `localStorage` key for the deleted recommendations the account hasn't confirmed removing yet. */
export const PENDING_STRATEGY_RECOMMENDATION_DELETES_KEY = "strategyRecommendations:pendingAccountDeletes";

// Module-level (not per-hook-instance) so multiple mounts of this hook in
// one page load share one account fetch and one "is this browser signed
// in" flag, rather than each firing its own GET on mount.
let remoteAvailable = false;
let remoteMergePromise: Promise<boolean> | null = null;
const accountDeletes = createAccountDeleteQueue(
  PENDING_STRATEGY_RECOMMENDATION_DELETES_KEY,
  (id) => deleteSavedStrategyRecommendationFromAccount(id),
  lastSyncedAccountId,
);
// Retrying deletes after a failed account load loads it again.
accountDeletes.onReload(() => {
  remoteMergePromise = null;
});

/** The account this page load merged with, or null when the answer didn't name one. */
let mergedAccountId: string | null = null;
/** This tool's entry in the shared per-account baseline of ids the account holds. */
const BASELINE_COLLECTION = "strategyRecommendations";

/** The stored baseline as it is right now, or null when there is none or storage is out of reach. */
function snapshotBaseline(): string | null {
  try {
    return localStorage.getItem(SYNCED_ID_BASELINE_KEY);
  } catch {
    return null;
  }
}

/** Whether two copies of a recommendation are the same save. */
function sameRecommendation(a: StrategyRecommendationRecord, b: StrategyRecommendationRecord): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Saves a recommendation to the account and, once it's there, remembers that
 * the account holds it. Best-effort: on failure the recommendation stays
 * local-only until a later successful sync (e.g. the next page load).
 */
function sendRecommendationSave(record: StrategyRecommendationRecord): void {
  const accountId = mergedAccountId;
  saveStrategyRecommendationToAccount(record).then(
    () => {
      if (!accountId) return;
      // Changed or deleted here since: that change's own request settles it.
      const local = getStrategyRecommendation(record.id);
      if (!local || !sameRecommendation(local, record)) return;
      // Null when another tab has since merged a different account: leave that one alone.
      const held = readSyncedIdBaseline(accountId, BASELINE_COLLECTION);
      if (held) writeSyncedIdBaseline(accountId, BASELINE_COLLECTION, held.add(record.id));
    },
    () => {},
  );
}

/** Merges the account's synced recommendations into local storage once per page load. Resolves to whether local storage changed. */
function ensureRemoteMerged(): Promise<boolean> {
  if (!remoteMergePromise) {
    // Read before asking: a recommendation another tab saves while the account
    // is answering is in the later baseline but not in the answer, and would
    // look deleted elsewhere.
    const baselineBefore = snapshotBaseline();
    remoteMergePromise = loadSavedStrategyRecommendations()
      .then((answer) => {
        if (answer === null) {
          accountDeletes.markSignedOut();
          return false;
        }
        const { recommendations: accountRecords, accountId } = answer;
        remoteAvailable = true;
        mergedAccountId = accountId;
        // One deleted here is never adopted back; it is deleted from the account instead.
        const remoteRecords = accountDeletes.applyToMerge(accountRecords, (record) => record.id, { accountId });

        // Still here though this account is deleting it: adopted from another account
        // that used this browser. Pushing it back up would undo the delete.
        const kept = new Set(remoteRecords);
        const deleting = new Set(accountRecords.filter((record) => !kept.has(record)).map((record) => record.id));
        const readopted = accountId ? listStrategyRecommendations().filter((record) => deleting.has(record.id)) : [];
        for (const record of readopted) deleteStrategyRecommendation(record.id);

        const localRecords = listStrategyRecommendations();
        const localById = new Map(localRecords.map((record) => [record.id, record]));
        const remoteIds = new Set(remoteRecords.map((record) => record.id));

        // In the baseline before the request and still in it: an AI case choice
        // set while the account was answering takes its id out.
        const heldBefore = accountId
          ? readSyncedIdBaseline(accountId, BASELINE_COLLECTION, { getItem: () => baselineBefore })
          : null;
        const heldNow = accountId ? readSyncedIdBaseline(accountId, BASELINE_COLLECTION) : null;
        const wasHeld = (id: string) => Boolean(heldBefore?.has(id) && heldNow?.has(id));

        let changed = readopted.length > 0;
        for (const remote of remoteRecords) {
          if (!localById.has(remote.id)) {
            adoptStrategyRecommendation(remote);
            changed = true;
          }
        }
        const unsaved: StrategyRecommendationRecord[] = [];
        for (const local of localRecords) {
          if (remoteIds.has(local.id)) continue;
          if (wasHeld(local.id)) {
            deleteStrategyRecommendation(local.id);
            changed = true;
          } else {
            unsaved.push(local);
          }
        }
        if (accountId) {
          // Leaves out a recommendation whose copy here differs and wasn't known
          // to be in the account: its AI case choice may never have got there.
          const held = remoteRecords.filter((remote) => {
            const local = localById.get(remote.id);
            return !local || wasHeld(remote.id) || sameRecommendation(local, remote);
          });
          writeSyncedIdBaseline(accountId, BASELINE_COLLECTION, held.map((record) => record.id));
        }
        // After the baseline is written, which they add to as they land.
        for (const local of unsaved) sendRecommendationSave(local);
        return changed;
      })
      .catch(() => {
        accountDeletes.markLoadFailed();
        return false;
      });
  }
  return remoteMergePromise;
}

export type UseStrategyRecommendationsResult = {
  /** `null` until the initial local read (and, if signed in, account merge) completes. */
  groups: StrategyRecommendationMatchupGroup[] | null;
  /**
   * `true` once the one-time account merge has finished — whether it adopted
   * records, found the browser signed out, or failed. Deep links wait for it
   * before saying an item isn't here.
   */
  settled: boolean;
  /** Whether this browser is signed in and syncing recommendation history to the account. */
  synced: boolean;
  appendRecommendation: (input: Omit<StrategyRecommendationRecord, "id">) => void;
  deleteRecommendation: (id: string) => void;
  /** Clears every recommendation for one matchup at once ("Clear all history for this matchup"). */
  deleteMatchupHistory: (matchupId: string) => void;
  /** Sets an already-persisted recommendation's `aiCaseChoice`, then re-syncs it to the account when signed in. */
  setAiCaseChoice: (id: string, aiCaseChoice: CaseChoiceAiResult) => void;
  /** Deletes the account hasn't taken, for `AccountDeleteFailuresNotice`. */
  deleteFailures: AccountDeleteFailures;
};

/**
 * Binds the current user's strategy-recommendation history: local-first
 * state (`state/strategyRecommendations.ts`), merged with and best-effort
 * synced to the account when signed in.
 */
export function useStrategyRecommendations(): UseStrategyRecommendationsResult {
  const [groups, setGroups] = useState<StrategyRecommendationMatchupGroup[] | null>(null);
  const [synced, setSynced] = useState(false);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    setGroups(buildStrategyRecommendationsPanelView());
    const mergeAccount = () => {
      ensureRemoteMerged().then((changed) => {
        setSynced(remoteAvailable);
        setSettled(true);
        if (changed) setGroups(buildStrategyRecommendationsPanelView());
      });
    };
    mergeAccount();
    return accountDeletes.onReload(mergeAccount);
  }, []);

  /**
   * Live-update the recommendation history when another browser tab builds
   * or clears a recommendation. A `storage` event never fires in the tab
   * that made the write, only in other tabs.
   */
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isStrategyLiveUpdateStorageEvent(event)) return;
      setGroups(buildStrategyRecommendationsPanelView());
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const appendRecommendation = useCallback((input: Omit<StrategyRecommendationRecord, "id">) => {
    const { record, trimmedIds } = appendStrategyRecommendation(input);
    setGroups(buildStrategyRecommendationsPanelView());
    if (remoteAvailable) sendRecommendationSave(record);
    accountDeletes.request(trimmedIds);
  }, []);

  const deleteRecommendation = useCallback((id: string) => {
    deleteStrategyRecommendation(id);
    setGroups(buildStrategyRecommendationsPanelView());
    accountDeletes.request([id]);
  }, []);

  const deleteMatchupHistory = useCallback((matchupId: string) => {
    const removedIds = deleteStrategyRecommendationsForMatchup(matchupId);
    if (removedIds.length === 0) return;
    setGroups(buildStrategyRecommendationsPanelView());
    accountDeletes.request(removedIds);
  }, []);

  const setAiCaseChoice = useCallback((id: string, aiCaseChoice: CaseChoiceAiResult) => {
    const updated = updateStrategyRecommendationAiCaseChoice(id, aiCaseChoice);
    if (!updated) return;
    forgetSyncedId(BASELINE_COLLECTION, id);
    setGroups(buildStrategyRecommendationsPanelView());
    if (remoteAvailable) sendRecommendationSave(updated);
  }, []);

  return {
    groups,
    settled,
    synced,
    appendRecommendation,
    deleteRecommendation,
    deleteMatchupHistory,
    setAiCaseChoice,
    deleteFailures: accountDeletes.failures,
  };
}
