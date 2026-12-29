"use client";

/**
 * @fileoverview Account-synced counsel-panel-assessment history — TODO.md
 * idea #4 ("AI Response-Outcome Charts"), "a timeline of past AI
 * counsel-panel assessments for a round, not just the latest" follow-up.
 *
 * Local-first, like `useJudgeDecisions`: `VulnerabilityChartsPanel` (the
 * sole consumer of `state/counselPanelAssessments.ts`) keeps
 * reading/writing `localStorage` through this hook, which stays fully
 * usable signed out. On mount, a one-time account merge (deduped across
 * instances via a module-level `remoteMergePromise`) reconciles local and
 * remote history — merged by each assessment's own `id` (not `roundId`,
 * since many assessments share a round): a remote assessment with no local
 * counterpart is adopted locally (`adoptCounselPanelAssessment`), and a
 * local-only assessment (saved before this feature existed, or saved
 * offline) is best-effort pushed up. Neither direction ever overwrites an
 * `id` both sides already have — an assessment is generated once and never
 * edited afterward, so there's nothing to reconcile beyond filling gaps.
 *
 * `appendAssessment` also enforces
 * `state/counselPanelAssessments.ts`'s
 * `MAX_COUNSEL_PANEL_ASSESSMENTS_PER_ROUND` cap, best-effort deleting any
 * ids trimmed locally from the account too.
 *
 * A deleted (or trimmed) assessment's id waits in
 * `accountDeletes` (persisted in `localStorage`) until the account confirms
 * its `DELETE`. The merge leaves it out and sends the delete again, so a
 * delete made while the merge is in flight, or one whose request failed,
 * isn't undone by this or a later page load.
 *
 * Each waiting delete belongs to the account it was made on, so signing in to
 * another account on this browser neither sends nor forgets it.
 *
 * An assessment deleted on another device is dropped here instead of being
 * pushed back up: `accountBaseline` remembers which ids the account held at
 * this browser's last merge, so one it held then and lacks now was deleted
 * elsewhere, while one it never held is still pushed.
 *
 * Also subscribes to the browser's `storage` event via `state/live-update.ts`'s
 * `isCounselPanelAssessmentsLiveUpdateStorageEvent`, mirroring
 * `useStrategyRecommendations`'s own `storage`-event subscription — an
 * assessment requested or a round's history cleared in another same-origin
 * tab refreshes this one too.
 *
 * @module hooks/useCounselPanelAssessments
 */

import { useCallback, useEffect, useState } from "react";
import { createAccountDeleteQueue, type AccountDeleteFailures } from "@debate-ai/research-evidence/src/account-sync/account-delete-queue";
import { createSyncedHistoryBaseline } from "@debate-ai/research-evidence/src/account-sync/synced-history-baseline";
import { lastSyncedAccountId } from "@debate-ai/research-evidence/src/account-sync/synced-id-baseline";
import {
  adoptCounselPanelAssessment,
  appendCounselPanelAssessment,
  buildCounselPanelAssessmentsPanelView,
  deleteCounselPanelAssessment,
  deleteCounselPanelAssessmentsForRound,
  listCounselPanelAssessments,
  type CounselPanelAssessmentRecord,
  type CounselPanelAssessmentRoundGroup,
} from "../state/counselPanelAssessments";
import {
  deleteSavedCounselPanelAssessmentFromAccount,
  loadSavedCounselPanelAssessments,
  saveCounselPanelAssessmentToAccount,
} from "../flow/counsel-panel-assessments-client";
import type { CounselPanelAiResult } from "../flow/response-outcome-ai";
import { isCounselPanelAssessmentsLiveUpdateStorageEvent } from "../state/live-update";

/** `localStorage` key for the deleted assessments the account hasn't confirmed removing yet. */
export const PENDING_COUNSEL_PANEL_ASSESSMENT_DELETES_KEY = "counselPanelAssessments:pendingAccountDeletes";

// Module-level (not per-hook-instance) so multiple mounts of this hook in
// one page load share one account fetch and one "is this browser signed
// in" flag, rather than each firing its own GET on mount.
let remoteAvailable = false;
let remoteMergePromise: Promise<boolean> | null = null;
const accountDeletes = createAccountDeleteQueue(
  PENDING_COUNSEL_PANEL_ASSESSMENT_DELETES_KEY,
  (id) => deleteSavedCounselPanelAssessmentFromAccount(id),
  lastSyncedAccountId,
);
// Retrying deletes after a failed account load loads it again.
accountDeletes.onReload(() => {
  remoteMergePromise = null;
});

/** Which assessments the account is known to hold, so the merge can spot ones deleted on another device. */
const accountBaseline = createSyncedHistoryBaseline("counselPanelAssessments");

/** Saves one assessment to the account, best-effort: on failure it stays local-only until a later merge pushes it. */
function pushAssessment(record: CounselPanelAssessmentRecord): void {
  saveCounselPanelAssessmentToAccount(record).then(
    () => accountBaseline.saved(record.id),
    () => {},
  );
}

/** Merges the account's synced assessments into local storage once per page load. Resolves to whether local storage changed. */
function ensureRemoteMerged(): Promise<boolean> {
  if (!remoteMergePromise) {
    const merge = accountBaseline.startMerge();
    remoteMergePromise = loadSavedCounselPanelAssessments()
      .then((answer) => {
        if (answer === null) {
          accountDeletes.markSignedOut();
          return false;
        }
        const { assessments: accountRecords, accountId } = answer;
        remoteAvailable = true;
        // One deleted here is never adopted back; it is deleted from the account instead.
        const remoteRecords = accountDeletes.applyToMerge(accountRecords, (record) => record.id, { accountId });

        // Still here though this account is deleting it: adopted from another account
        // that used this browser. Pushing it back up would undo the delete.
        const kept = new Set(remoteRecords);
        const deleting = new Set(accountRecords.filter((record) => !kept.has(record)).map((record) => record.id));
        const readopted = accountId ? listCounselPanelAssessments().filter((record) => deleting.has(record.id)) : [];
        for (const record of readopted) deleteCounselPanelAssessment(record.id);

        const localRecords = listCounselPanelAssessments();
        const localIds = new Set(localRecords.map((record) => record.id));
        const remoteIds = new Set(remoteRecords.map((record) => record.id));

        const deletedElsewhere = merge.settle(accountId, localIds, remoteIds);
        for (const id of deletedElsewhere) deleteCounselPanelAssessment(id);

        let changed = deletedElsewhere.size > 0 || readopted.length > 0;
        for (const remote of remoteRecords) {
          if (!localIds.has(remote.id)) {
            adoptCounselPanelAssessment(remote);
            changed = true;
          }
        }
        for (const local of localRecords) {
          if (!remoteIds.has(local.id) && !deletedElsewhere.has(local.id)) pushAssessment(local);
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

export type UseCounselPanelAssessmentsResult = {
  /** `null` until the initial local read (and, if signed in, account merge) completes. */
  groups: CounselPanelAssessmentRoundGroup[] | null;
  /** Whether this browser is signed in and syncing assessment history to the account. */
  synced: boolean;
  appendAssessment: (roundId: string, result: CounselPanelAiResult) => CounselPanelAssessmentRecord;
  deleteAssessment: (id: string) => void;
  /** Clears every assessment for one round at once ("Clear all history for this round"). */
  deleteRoundHistory: (roundId: string) => void;
  /** Deletes the account hasn't taken, for `AccountDeleteFailuresNotice`. */
  deleteFailures: AccountDeleteFailures;
};

/**
 * Binds the current user's counsel-panel-assessment history: local-first
 * state (`state/counselPanelAssessments.ts`), merged with and best-effort
 * synced to the account when signed in.
 */
export function useCounselPanelAssessments(): UseCounselPanelAssessmentsResult {
  const [groups, setGroups] = useState<CounselPanelAssessmentRoundGroup[] | null>(null);
  const [synced, setSynced] = useState(false);

  useEffect(() => {
    setGroups(buildCounselPanelAssessmentsPanelView());
    const mergeAccount = () => {
      ensureRemoteMerged().then((changed) => {
        setSynced(remoteAvailable);
        if (changed) setGroups(buildCounselPanelAssessmentsPanelView());
      });
    };
    mergeAccount();
    return accountDeletes.onReload(mergeAccount);
  }, []);

  /**
   * Live-update the assessment history when another browser tab requests an
   * assessment or clears a round's history. A `storage` event never fires in
   * the tab that made the write, only in other tabs.
   */
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isCounselPanelAssessmentsLiveUpdateStorageEvent(event)) return;
      setGroups(buildCounselPanelAssessmentsPanelView());
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const appendAssessment = useCallback((roundId: string, result: CounselPanelAiResult) => {
    const { record, trimmedIds } = appendCounselPanelAssessment({ roundId, result, generatedAt: Date.now() });
    setGroups(buildCounselPanelAssessmentsPanelView());
    if (remoteAvailable) pushAssessment(record);
    accountDeletes.request(trimmedIds);
    return record;
  }, []);

  const deleteAssessment = useCallback((id: string) => {
    deleteCounselPanelAssessment(id);
    setGroups(buildCounselPanelAssessmentsPanelView());
    accountDeletes.request([id]);
  }, []);

  const deleteRoundHistory = useCallback((roundId: string) => {
    const removedIds = deleteCounselPanelAssessmentsForRound(roundId);
    if (removedIds.length === 0) return;
    setGroups(buildCounselPanelAssessmentsPanelView());
    accountDeletes.request(removedIds);
  }, []);

  return {
    groups,
    synced,
    appendAssessment,
    deleteAssessment,
    deleteRoundHistory,
    deleteFailures: accountDeletes.failures,
  };
}
