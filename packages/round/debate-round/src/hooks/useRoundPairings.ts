"use client";

/**
 * @fileoverview Account-synced round pairings — idea #12 ("Pre-Round
 * Intelligence Panel")'s "A manual pairing/room-assignment entry form as
 * the practical stand-in" follow-up in TODO.md.
 *
 * Local-first, like `useWordCountRounds`: `PreRoundBriefingsPanel` (the sole
 * consumer of `state/roundPairings.ts`) keeps reading/writing `localStorage`
 * through this hook, which stays fully usable signed out. On mount, a
 * one-time account merge (deduped across instances via a module-level
 * `remoteMergePromise`) reconciles local and remote pairings — merged by
 * `roundId`: a remote pairing with no local counterpart is adopted locally
 * (`adoptRoundPairing`), and a local-only pairing (saved before this feature
 * existed, or saved offline) is best-effort pushed up. When both sides hold a
 * `roundId` and the copies differ, a copy here with no unsent edit takes the
 * account's, and an unsent edit is sent again if it is the newer one
 * (`updatedAt`). On this browser's first merge with an account the account's
 * copy wins: round ids are typed freely, so the one here may be a pairing
 * another person left on a shared computer.
 *
 * A deleted pairing waits in `accountDeletes` (persisted in `localStorage`)
 * until the account confirms its `DELETE`: the merge doesn't adopt it back and
 * sends the delete again, so a delete made during the merge, or one that
 * failed, isn't undone by this or a later page load. Saving the round's
 * pairing again cancels it, on this device or, going by `updatedAt`, another.
 *
 * A pairing deleted on another device is dropped here instead of being pushed
 * back up. The ids the account held at this browser's last merge are remembered
 * per account (`account-sync/synced-id-baseline.ts`); a local pairing that was
 * in the account then and is gone now was deleted elsewhere. An id is
 * remembered only while this browser's copy is known to have reached the
 * account, so an edit that never got there is pushed, not dropped.
 *
 * @module hooks/useRoundPairings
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
import { preferNewerRecord } from "@debate-ai/research-evidence/src/account-sync/prefer-newer-record";
import {
  adoptRoundPairing,
  buildRoundPairingsPanelView,
  deleteRoundPairing,
  getRoundPairing,
  saveRoundPairing,
  type RoundPairingRecord,
} from "../state/roundPairings";
import {
  deleteSavedRoundPairingFromAccount,
  loadSavedRoundPairings,
  saveRoundPairingToAccount,
} from "../round/round-pairings-client";
import { isPreRoundBriefingsPanelLiveUpdateStorageEvent } from "../flow/live-update";

/** `localStorage` key for the deleted pairings the account hasn't confirmed removing yet. */
export const PENDING_ROUND_PAIRING_DELETES_KEY = "roundPairings:pendingAccountDeletes";

// Module-level (not per-hook-instance) so multiple mounts of this hook in
// one page load share one account fetch and one "is this browser signed
// in" flag, rather than each firing its own GET on mount.
let remoteAvailable = false;
let remoteMergePromise: Promise<boolean> | null = null;
const accountDeletes = createAccountDeleteQueue(
  PENDING_ROUND_PAIRING_DELETES_KEY,
  (roundId) => deleteSavedRoundPairingFromAccount(roundId),
  lastSyncedAccountId,
);
// Retrying deletes after a failed account load loads it again.
accountDeletes.onReload(() => {
  remoteMergePromise = null;
});

/** The account this page load merged with, or null when the answer didn't name one. */
let mergedAccountId: string | null = null;
/** This tool's entry in the shared per-account baseline of ids the account holds. */
const BASELINE_COLLECTION = "roundPairings";

/** The stored baseline as it is right now, or null when there is none or storage is out of reach. */
function snapshotBaseline(): string | null {
  try {
    return localStorage.getItem(SYNCED_ID_BASELINE_KEY);
  } catch {
    return null;
  }
}

/** Whether two copies of a pairing are the same save. */
function samePairing(a: RoundPairingRecord, b: RoundPairingRecord): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Saves a pairing to the account and, once it's there, remembers that the
 * account holds it. Best-effort: on failure the pairing stays local-only until
 * a later successful sync (e.g. the next save or page load).
 */
function sendPairingSave(record: RoundPairingRecord): void {
  const accountId = mergedAccountId;
  saveRoundPairingToAccount(record).then(
    () => {
      if (!accountId) return;
      // Edited or deleted here since: that change's own request settles it.
      const local = getRoundPairing(record.roundId);
      if (!local || !samePairing(local, record)) return;
      // Null when another tab has since merged a different account: leave that one alone.
      const held = readSyncedIdBaseline(accountId, BASELINE_COLLECTION);
      if (held) writeSyncedIdBaseline(accountId, BASELINE_COLLECTION, held.add(record.roundId));
    },
    () => {},
  );
}

/** Merges the account's synced pairings into local storage once per page load. Resolves to whether local storage changed. */
function ensureRemoteMerged(): Promise<boolean> {
  if (!remoteMergePromise) {
    // Read before asking: a pairing another tab saves while the account is
    // answering is in the later baseline but not in the answer, and would look
    // deleted elsewhere.
    const baselineBefore = snapshotBaseline();
    const localBefore = new Map(buildRoundPairingsPanelView().map((record) => [record.roundId, record]));
    remoteMergePromise = loadSavedRoundPairings()
      .then((answer) => {
        if (answer === null) {
          accountDeletes.markSignedOut();
          return false;
        }
        const { pairings: accountRecords, accountId } = answer;
        remoteAvailable = true;
        mergedAccountId = accountId;
        // One deleted here is never adopted back; it is deleted from the account instead.
        const remoteRecords = accountDeletes.applyToMerge(accountRecords, (record) => record.roundId, {
          savedAtOf: (record) => record.updatedAt,
          accountId,
        });

        const localRecords = buildRoundPairingsPanelView();
        const localById = new Map(localRecords.map((record) => [record.roundId, record]));
        const remoteIds = new Set(remoteRecords.map((record) => record.roundId));

        // In the baseline before the request and still in it: an edit made
        // while the account was answering takes its id out.
        const heldBefore = accountId
          ? readSyncedIdBaseline(accountId, BASELINE_COLLECTION, { getItem: () => baselineBefore })
          : null;
        const heldNow = accountId ? readSyncedIdBaseline(accountId, BASELINE_COLLECTION) : null;
        // An edit another tab made and saved meanwhile puts the id back, so the
        // copy itself must be unchanged too: the answer may predate that edit.
        const editedMeanwhile = (local: RoundPairingRecord) => {
          const before = localBefore.get(local.roundId);
          return !before || !samePairing(before, local);
        };
        const wasHeld = (local: RoundPairingRecord) =>
          Boolean(heldBefore?.has(local.roundId) && heldNow?.has(local.roundId)) && !editedMeanwhile(local);
        /** Whether the copy here is an edit to send, rather than one the account's copy replaces. */
        const isNewerEdit = (local: RoundPairingRecord, remote: RoundPairingRecord) =>
          !wasHeld(local) &&
          // With no baseline, a copy that was already here may be another account's pairing for the same round id.
          (heldBefore !== null || editedMeanwhile(local)) &&
          preferNewerRecord(local, remote) === "local";

        let changed = false;
        const unsaved: RoundPairingRecord[] = [];
        for (const remote of remoteRecords) {
          const local = localById.get(remote.roundId);
          if (local && samePairing(local, remote)) continue;
          // An answer that doesn't name its account only fills gaps.
          if (local && !accountId) continue;
          if (local && isNewerEdit(local, remote)) {
            unsaved.push(local);
          } else {
            adoptRoundPairing(remote);
            changed = true;
          }
        }
        for (const local of localRecords) {
          if (remoteIds.has(local.roundId)) continue;
          if (wasHeld(local)) {
            deleteRoundPairing(local.roundId);
            changed = true;
          } else {
            unsaved.push(local);
          }
        }
        if (accountId) {
          // Leaves out an edit still to be sent: it joins once it gets there.
          const unsavedIds = new Set(unsaved.map((record) => record.roundId));
          const held = remoteRecords.filter((remote) => !unsavedIds.has(remote.roundId));
          writeSyncedIdBaseline(accountId, BASELINE_COLLECTION, held.map((record) => record.roundId));
        }
        // After the baseline is written, which they add to as they land.
        for (const local of unsaved) sendPairingSave(local);
        return changed;
      })
      .catch(() => {
        accountDeletes.markLoadFailed();
        return false;
      });
  }
  return remoteMergePromise;
}

export type UseRoundPairingsResult = {
  /** `null` until the initial local read (and, if signed in, account merge) completes. */
  pairings: RoundPairingRecord[] | null;
  /**
   * `true` once the one-time account merge has finished — whether it adopted
   * records, found the browser signed out, or failed. Deep links wait for it
   * before saying an item isn't here.
   */
  settled: boolean;
  /** Whether this browser is signed in and syncing pairings to the account. */
  synced: boolean;
  savePairing: (record: RoundPairingRecord) => void;
  deletePairing: (roundId: string) => void;
  /** Deletes the account hasn't taken, for `AccountDeleteFailuresNotice`. */
  deleteFailures: AccountDeleteFailures;
};

/**
 * Binds the current user's round pairings: local-first state
 * (`state/roundPairings.ts`), merged with and best-effort synced to the
 * account when signed in.
 */
export function useRoundPairings(): UseRoundPairingsResult {
  const [pairings, setPairings] = useState<RoundPairingRecord[] | null>(null);
  const [synced, setSynced] = useState(false);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    setPairings(buildRoundPairingsPanelView());
    const mergeAccount = () => {
      ensureRemoteMerged().then((changed) => {
        setSynced(remoteAvailable);
        setSettled(true);
        if (changed) setPairings(buildRoundPairingsPanelView());
      });
    };
    mergeAccount();
    return accountDeletes.onReload(mergeAccount);
  }, []);

  /**
   * Live-update pairings when another browser tab saves/removes one — a
   * `storage` event never fires in the tab that made the write, only in
   * other same-origin tabs. Shares `PreRoundBriefingsPanel`'s combined
   * predicate (it also covers `preRoundBriefings`/`ownRoundHistory`, which
   * this hook doesn't read — an extra re-read of `roundPairings` on those
   * writes is harmless).
   */
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isPreRoundBriefingsPanelLiveUpdateStorageEvent(event)) return;
      setPairings(buildRoundPairingsPanelView());
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const savePairing = useCallback((record: RoundPairingRecord) => {
    saveRoundPairing(record);
    // Saving a pairing for a round whose delete was pending keeps it after all.
    accountDeletes.cancel(record.roundId);
    forgetSyncedId(BASELINE_COLLECTION, record.roundId);
    setPairings(buildRoundPairingsPanelView());
    if (remoteAvailable) {
      // The stamped copy: another device compares its `updatedAt` with a pending delete.
      sendPairingSave(getRoundPairing(record.roundId) ?? record);
    }
  }, []);

  const deletePairing = useCallback((roundId: string) => {
    deleteRoundPairing(roundId);
    setPairings(buildRoundPairingsPanelView());
    accountDeletes.request([roundId], Date.now());
  }, []);

  return { pairings, settled, synced, savePairing, deletePairing, deleteFailures: accountDeletes.failures };
}
