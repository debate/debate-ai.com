"use client";

/**
 * @fileoverview Account-synced judge-decision history — TODO.md idea #5
 * ("AI Judge Decision Modes"), "(b) a decision history log per round
 * instead of only the latest result" follow-up.
 *
 * Local-first, like `useWordCountRounds`: `JudgeDecisionPanel` (the sole
 * consumer of `state/judgeDecisions.ts`) keeps reading/writing
 * `localStorage` through this hook, which stays fully usable signed out.
 * On mount, a one-time account merge (deduped across instances via a
 * module-level `remoteMergePromise`, mirroring `useWordCountRounds`)
 * reconciles local and remote history — merged by each decision's own
 * `id` (not `roundId`, since many decisions share a round): a remote
 * decision with no local counterpart is adopted locally
 * (`adoptJudgeDecision`), and a local-only decision (saved before this
 * feature existed, or saved offline) is best-effort pushed up. Neither
 * direction ever overwrites an `id` both sides already have — a judge
 * decision is generated once and never edited afterward, so there's
 * nothing to reconcile beyond filling gaps.
 *
 * `appendDecision` also enforces `state/judgeDecisions.ts`'s
 * `MAX_JUDGE_DECISIONS_PER_ROUND` cap, best-effort deleting any ids trimmed
 * locally from the account too. The merge above re-applies the same cap to
 * the merged set (`trimJudgeDecisionsToCap`): two devices that each stayed
 * under it for one round no longer add up past it, and a remote copy of an
 * already-trimmed decision (its account delete failed) is trimmed again and
 * re-deleted from the account instead of being adopted back for good.
 *
 * A deleted (or trimmed) decision's id waits in
 * `accountDeletes` (persisted in `localStorage`) until the account confirms
 * its `DELETE`. The merge leaves it out and sends the delete again, so a
 * delete made while the merge is in flight, or one whose request failed,
 * isn't undone by this or a later page load.
 *
 * Each waiting delete belongs to the account it was made on, so signing in to
 * another account on this browser neither sends nor forgets it.
 *
 * A decision deleted on another device is dropped here instead of being
 * pushed back up: `accountBaseline` remembers which ids the account held at
 * this browser's last merge, so one it held then and lacks now was deleted
 * elsewhere, while one it never held is still pushed.
 *
 * Every successful account save answers the ids the account trimmed to keep
 * that round at the cap (`trimmedIds`, which can include the saved decision
 * itself when an older client already filled the round with newer ones).
 * Those are dropped from this device too (`dropAccountTrimmedLocally`) and
 * every mounted panel re-renders, so the history shown matches the account
 * and the next merge doesn't push a trimmed decision back up.
 *
 * Also live-updates across browser tabs: a `storage`-event listener (see
 * `state/live-update.ts#isJudgeDecisionPanelLiveUpdateStorageEvent`)
 * refreshes the rendered decision history when another tab requests,
 * clears, or bulk-clears a round's decisions — closing the "Every other
 * localStorage-backed panel in this repo still has no cross-tab
 * live-update mechanism" Known gap noted in `shared-flow-sync.md`, for
 * `JudgeDecisionPanel`.
 *
 * @module hooks/useJudgeDecisions
 */

import { useCallback, useEffect, useState } from "react";
import { createAccountDeleteQueue, type AccountDeleteFailures } from "@debate-ai/research-evidence/src/account-sync/account-delete-queue";
import { createSyncedHistoryBaseline } from "@debate-ai/research-evidence/src/account-sync/synced-history-baseline";
import { lastSyncedAccountId } from "@debate-ai/research-evidence/src/account-sync/synced-id-baseline";
import {
  adoptJudgeDecision,
  appendJudgeDecision,
  buildJudgeDecisionsPanelView,
  deleteJudgeDecision,
  deleteJudgeDecisionsForRound,
  listJudgeDecisions,
  trimJudgeDecisionsToCap,
  type JudgeDecisionRecord,
  type JudgeDecisionRoundGroup,
} from "../state/judgeDecisions";
import { isJudgeDecisionPanelLiveUpdateStorageEvent } from "../state/live-update";
import {
  deleteSavedJudgeDecisionFromAccount,
  loadSavedJudgeDecisions,
  saveJudgeDecisionToAccount,
} from "../round/judge-decisions-client";

/** `localStorage` key for the deleted decisions the account hasn't confirmed removing yet. */
export const PENDING_JUDGE_DECISION_DELETES_KEY = "judgeDecisions:pendingAccountDeletes";

// Module-level (not per-hook-instance) so multiple mounts of this hook in
// one page load share one account fetch and one "is this browser signed
// in" flag, rather than each firing its own GET on mount.
let remoteAvailable = false;
let remoteMergePromise: Promise<boolean> | null = null;
const accountDeletes = createAccountDeleteQueue(
  PENDING_JUDGE_DECISION_DELETES_KEY,
  (id) => deleteSavedJudgeDecisionFromAccount(id),
  lastSyncedAccountId,
);
// Retrying deletes after a failed account load loads it again.
accountDeletes.onReload(() => {
  remoteMergePromise = null;
});
/** Which decisions the account is known to hold, so the merge can spot ones deleted on another device. */
const accountBaseline = createSyncedHistoryBaseline("judgeDecisions");
/** Each mounted hook's re-render, called when an account save trims decisions this device still had. */
const refreshListeners = new Set<() => void>();

/**
 * Removes from local storage the decisions the account trimmed on a save,
 * then re-renders every mounted panel. Ids this device doesn't hold are
 * ignored; the account already deleted them, so nothing is sent back.
 */
function dropAccountTrimmedLocally(trimmedIds: readonly string[]): void {
  if (trimmedIds.length === 0) return;
  const localIds = new Set(listJudgeDecisions().map((record) => record.id));
  let changed = false;
  for (const id of trimmedIds) {
    if (!localIds.has(id)) continue;
    deleteJudgeDecision(id);
    changed = true;
  }
  if (changed) for (const refresh of refreshListeners) refresh();
}

/** Saves one decision to the account, best-effort, then applies the account's trim locally. */
function pushDecision(record: JudgeDecisionRecord): void {
  saveJudgeDecisionToAccount(record)
    .then(({ trimmedIds }) => {
      accountBaseline.saved(record.id);
      dropAccountTrimmedLocally(trimmedIds);
    })
    .catch(() => {
      // Best-effort: the decision stays saved locally, matching
      // useWordCountRounds's "local apply is never blocked by a sync
      // failure" convention; a later merge pushes it again.
    });
}

/** Merges the account's synced decisions into local storage once per page load. Resolves to whether local storage changed. */
function ensureRemoteMerged(): Promise<boolean> {
  if (!remoteMergePromise) {
    const merge = accountBaseline.startMerge();
    remoteMergePromise = loadSavedJudgeDecisions()
      .then((answer) => {
        if (answer === null) {
          accountDeletes.markSignedOut();
          return false;
        }
        const { decisions: accountRecords, accountId } = answer;
        remoteAvailable = true;
        // One deleted here is never adopted back; it is deleted from the account instead.
        const remoteRecords = accountDeletes.applyToMerge(accountRecords, (record) => record.id, { accountId });

        // Still here though this account is deleting it: adopted from another account
        // that used this browser. Pushing it back up would undo the delete.
        const kept = new Set(remoteRecords);
        const deleting = new Set(accountRecords.filter((record) => !kept.has(record)).map((record) => record.id));
        const readopted = accountId ? listJudgeDecisions().filter((record) => deleting.has(record.id)) : [];
        for (const record of readopted) deleteJudgeDecision(record.id);

        const heldLocally = listJudgeDecisions();
        const localIds = new Set(heldLocally.map((record) => record.id));
        const remoteIds = new Set(remoteRecords.map((record) => record.id));

        // Before the cap below, so one deleted elsewhere can't crowd out one that wasn't.
        const deletedElsewhere = merge.settle(accountId, localIds, remoteIds);
        for (const id of deletedElsewhere) deleteJudgeDecision(id);
        const localRecords = heldLocally.filter((record) => !deletedElsewhere.has(record.id));

        let changed = deletedElsewhere.size > 0 || readopted.length > 0;
        for (const remote of remoteRecords) {
          if (!localIds.has(remote.id)) {
            adoptJudgeDecision(remote);
            changed = true;
          }
        }
        // Adopting one by one skips the per-round cap, so re-apply it to the
        // merged set: a trimmed id the account holds is deleted there, and a
        // trimmed local-only one is simply never pushed up.
        const trimmed = new Set(trimJudgeDecisionsToCap());
        if (trimmed.size > 0) changed = true;
        accountDeletes.request([...trimmed].filter((id) => remoteIds.has(id)));

        for (const local of localRecords) {
          if (!remoteIds.has(local.id) && !trimmed.has(local.id)) {
            // Stays local-only if this fails, until a later successful sync.
            pushDecision(local);
          }
        }
        return changed;
      })
      .catch(() => {
        accountDeletes.markLoadFailed();
        return false;
      });
  }
  return remoteMergePromise;
}

export type UseJudgeDecisionsResult = {
  /** `null` until the initial local read (and, if signed in, account merge) completes. */
  groups: JudgeDecisionRoundGroup[] | null;
  /** Whether this browser is signed in and syncing decision history to the account. */
  synced: boolean;
  /**
   * Whether the one-time account merge has finished (signed out or failed counts
   * as finished). Until then a `?decision=` id that isn't on this device may
   * still be on its way from the account.
   */
  settled: boolean;
  appendDecision: (input: Omit<JudgeDecisionRecord, "id">) => void;
  deleteDecision: (id: string) => void;
  /** Clears every decision for one round at once ("Clear all history for this round"). */
  deleteRoundHistory: (roundId: string) => void;
  /** Deletes the account hasn't taken, for `AccountDeleteFailuresNotice`. */
  deleteFailures: AccountDeleteFailures;
};

/**
 * Binds the current user's judge-decision history: local-first state
 * (`state/judgeDecisions.ts`), merged with and best-effort synced to the
 * account when signed in.
 */
export function useJudgeDecisions(): UseJudgeDecisionsResult {
  const [groups, setGroups] = useState<JudgeDecisionRoundGroup[] | null>(null);
  const [synced, setSynced] = useState(false);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    const refresh = () => setGroups(buildJudgeDecisionsPanelView());
    refreshListeners.add(refresh);
    return () => {
      refreshListeners.delete(refresh);
    };
  }, []);

  useEffect(() => {
    setGroups(buildJudgeDecisionsPanelView());
    const mergeAccount = () => {
      ensureRemoteMerged().then((changed) => {
        setSynced(remoteAvailable);
        if (changed) setGroups(buildJudgeDecisionsPanelView());
        setSettled(true);
      });
    };
    mergeAccount();
    return accountDeletes.onReload(mergeAccount);
  }, []);

  // `storage` never fires in the tab that made the write — only in other
  // same-origin tabs — so this is what lets a decision requested/cleared in
  // one tab show up in another without a manual reload.
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (isJudgeDecisionPanelLiveUpdateStorageEvent(event)) {
        setGroups(buildJudgeDecisionsPanelView());
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const appendDecision = useCallback((input: Omit<JudgeDecisionRecord, "id">) => {
    const { record, trimmedIds } = appendJudgeDecision(input);
    setGroups(buildJudgeDecisionsPanelView());
    if (remoteAvailable) pushDecision(record);
    accountDeletes.request(trimmedIds);
  }, []);

  const deleteDecision = useCallback((id: string) => {
    deleteJudgeDecision(id);
    setGroups(buildJudgeDecisionsPanelView());
    accountDeletes.request([id]);
  }, []);

  const deleteRoundHistory = useCallback((roundId: string) => {
    const removedIds = deleteJudgeDecisionsForRound(roundId);
    if (removedIds.length === 0) return;
    setGroups(buildJudgeDecisionsPanelView());
    accountDeletes.request(removedIds);
  }, []);

  return {
    groups,
    synced,
    settled,
    appendDecision,
    deleteDecision,
    deleteRoundHistory,
    deleteFailures: accountDeletes.failures,
  };
}
