"use client";

/**
 * @fileoverview Account-synced custom opponent persona library — the "🤖 AI
 * Practice Opponent" idea's "share a custom-authored persona across a team
 * instead of per-user only" Next item in TODO.md's Research Crowdsourcing
 * Organizer Features.
 *
 * Local-first, like `useDrillSets`: the practice-round setup keeps
 * reading/writing `localStorage` through this hook, which stays fully
 * usable signed out. On mount, a one-time account merge (deduped across
 * instances via a module-level `remoteMergePromise`, mirroring
 * `useDrillSets`) reconciles local and remote library entries by `id`: a
 * remote entry with no local counterpart is adopted locally, a local-only
 * entry is best-effort pushed up, and an `id` present on both sides is
 * resolved via `resolveCustomOpponentPersonaLibraryConflict` — the newer
 * `updatedAt` wins. Every interactive mutation (`saveEntry`,
 * `deleteEntry`) applies locally first, then best-effort pushes the
 * freshly-stamped entry (or delete) to the account when signed in — the
 * local apply is never blocked by a sync failure, matching every other
 * synced-history hook's convention.
 *
 * A deleted entry's id waits in
 * `accountDeletes` (persisted in `localStorage`) until the account confirms
 * its `DELETE`. The merge leaves it out and sends the delete again, so a
 * delete made while the merge is in flight, or one whose request failed,
 * isn't undone by this or a later page load.
 * Saving the entry again cancels it.
 *
 * A persona deleted on another device is dropped here instead of being pushed back
 * up: `accountBaseline` remembers which copies the account held, so the same
 * copy missing from it now was deleted elsewhere. One edited since, or never
 * saved to the account, is still pushed.
 *
 * `sharedByTeam` is a separate, read-only fetch of every other user's
 * `shared: true` entries (no session required) — it is never merged into
 * local storage, since it isn't this browser's own library to edit.
 *
 * @module hooks/useCustomOpponentPersonaLibrary
 */

import { useCallback, useEffect, useState } from "react";
import {
  createAccountDeleteQueue,
  type AccountDeleteFailures,
} from "@debate-ai/research-evidence/src/account-sync/account-delete-queue";
import { lastSyncedAccountId } from "@debate-ai/research-evidence/src/account-sync/synced-id-baseline";
import { createSyncedRecordBaseline } from "@debate-ai/research-evidence/src/account-sync/synced-record-baseline";
import {
  buildCustomOpponentPersonaLibraryPanelView,
  createOrUpdateCustomOpponentPersonaLibraryEntry,
  deleteCustomOpponentPersonaLibraryEntry as deleteEntryLocal,
  getCustomOpponentPersonaLibraryEntry,
  listCustomOpponentPersonaLibrary,
  planCustomOpponentPersonaLibraryMerge,
  saveCustomOpponentPersonaLibraryEntry as adoptEntryLocal,
  type SavedCustomOpponentPersona,
} from "../state/customOpponentPersonaLibrary";
import {
  deleteCustomOpponentPersonaFromAccount,
  loadMyCustomOpponentPersonas,
  listSharedCustomOpponentPersonas,
  saveCustomOpponentPersonaToAccount,
} from "../round/custom-opponent-persona-library-client";
import type { CustomOpponentPersonaLibraryEntryInput } from "@debate-ai/speech-writer/src/opponent/opponent-persona-library";

/** `localStorage` key for the deleted personas the account hasn't confirmed removing yet. */
export const PENDING_CUSTOM_OPPONENT_PERSONA_DELETES_KEY = "customOpponentPersonas:pendingAccountDeletes";

// Module-level (not per-hook-instance) so multiple mounts of this hook in
// one page load share one account fetch and one "is this browser signed
// in" flag, rather than each firing its own GET on mount.
let remoteAvailable = false;
let remoteMergePromise: Promise<boolean> | null = null;
const accountDeletes = createAccountDeleteQueue(
  PENDING_CUSTOM_OPPONENT_PERSONA_DELETES_KEY,
  (id) => deleteCustomOpponentPersonaFromAccount(id),
  lastSyncedAccountId,
);
// Retrying deletes after a failed account load loads it again.
accountDeletes.onReload(() => {
  remoteMergePromise = null;
});
/** Which copies the account is known to hold, so the merge can spot personas deleted on another device. */
const accountBaseline = createSyncedRecordBaseline("customOpponentPersonaLibrary");

/** Saves one entry to the account, best-effort: it is already saved locally, and a later merge pushes it again. */
function sendToAccount(entry: SavedCustomOpponentPersona): void {
  saveCustomOpponentPersonaToAccount(entry).then(accountBaseline.trackSave(entry), () => {});
}

/** Merges the account's synced library entries into local storage once per page load. Resolves to whether local storage changed. */
function ensureRemoteMerged(): Promise<boolean> {
  if (!remoteMergePromise) {
    const merge = accountBaseline.startMerge();
    remoteMergePromise = loadMyCustomOpponentPersonas()
      .then((answer) => {
        if (answer === null) {
          accountDeletes.markSignedOut();
          return false;
        }
        remoteAvailable = true;
        // One deleted here is never adopted back; it is deleted from the account instead.
        const remoteEntries = accountDeletes.applyToMerge(answer.records, (entry) => entry.id, {
          accountId: answer.accountId,
        });

        const deletedElsewhere = merge.settle(answer.accountId, listCustomOpponentPersonaLibrary(), remoteEntries);
        for (const id of deletedElsewhere) deleteEntryLocal(id);

        const localEntries = listCustomOpponentPersonaLibrary();
        const { adopt, pushLocal } = planCustomOpponentPersonaLibraryMerge(localEntries, remoteEntries);

        for (const remote of adopt) adoptEntryLocal(remote);
        for (const local of pushLocal) sendToAccount(local);
        return adopt.length > 0 || deletedElsewhere.size > 0;
      })
      .catch(() => {
        accountDeletes.markLoadFailed();
        return false;
      });
  }
  return remoteMergePromise;
}

/** Best-effort pushes the current (freshly stamped) local copy of `id` to the account, if signed in. */
function pushToAccount(id: string): void {
  // Saving an entry whose delete was pending (e.g. from an edit form still open) keeps it after all.
  accountDeletes.cancel(id);
  if (!remoteAvailable) return;
  const stamped = getCustomOpponentPersonaLibraryEntry(id);
  if (stamped) sendToAccount(stamped);
}

export type UseCustomOpponentPersonaLibraryResult = {
  /** `null` until the initial local read (and, if signed in, account merge) completes. */
  library: SavedCustomOpponentPersona[] | null;
  /**
   * `true` once the one-time account merge has finished — whether it adopted
   * entries, found the browser signed out, or failed. Deep links wait for it
   * before saying an entry isn't here.
   */
  settled: boolean;
  /** Whether this browser is signed in and syncing the library to the account. */
  synced: boolean;
  /** Every other user's `shared: true` entries. `null` until the first fetch resolves (or fails). */
  sharedByTeam: SavedCustomOpponentPersona[] | null;
  saveEntry: (input: CustomOpponentPersonaLibraryEntryInput) => SavedCustomOpponentPersona;
  deleteEntry: (id: string) => void;
  refreshSharedByTeam: () => void;
  /** Deletes the account didn't take, for `AccountDeleteFailuresNotice`. */
  deleteFailures: AccountDeleteFailures;
};

/**
 * Binds the current user's custom opponent persona library: local-first
 * state (`state/customOpponentPersonaLibrary.ts`), merged with and
 * best-effort synced to the account when signed in, plus a read-only fetch
 * of the team's shared entries.
 */
export function useCustomOpponentPersonaLibrary(): UseCustomOpponentPersonaLibraryResult {
  const [library, setLibrary] = useState<SavedCustomOpponentPersona[] | null>(null);
  const [synced, setSynced] = useState(false);
  const [settled, setSettled] = useState(false);
  const [sharedByTeam, setSharedByTeam] = useState<SavedCustomOpponentPersona[] | null>(null);

  const refreshSharedByTeam = useCallback(() => {
    listSharedCustomOpponentPersonas()
      .then(setSharedByTeam)
      .catch(() => setSharedByTeam([]));
  }, []);

  useEffect(() => {
    setLibrary(buildCustomOpponentPersonaLibraryPanelView());
    const mergeAccount = () => {
      ensureRemoteMerged().then((changed) => {
        setSynced(remoteAvailable);
        setSettled(true);
        if (changed) setLibrary(buildCustomOpponentPersonaLibraryPanelView());
      });
    };
    mergeAccount();
    refreshSharedByTeam();
    return accountDeletes.onReload(mergeAccount);
  }, [refreshSharedByTeam]);

  const saveEntry = useCallback((input: CustomOpponentPersonaLibraryEntryInput) => {
    const entry = createOrUpdateCustomOpponentPersonaLibraryEntry(input);
    setLibrary(buildCustomOpponentPersonaLibraryPanelView());
    pushToAccount(entry.id);
    return entry;
  }, []);

  const deleteEntry = useCallback((id: string) => {
    deleteEntryLocal(id);
    setLibrary(buildCustomOpponentPersonaLibraryPanelView());
    accountDeletes.request([id]);
  }, []);

  return {
    library,
    settled,
    synced,
    sharedByTeam,
    saveEntry,
    deleteEntry,
    refreshSharedByTeam,
    deleteFailures: accountDeletes.failures,
  };
}
