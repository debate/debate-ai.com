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
 * existed, or saved offline) is best-effort pushed up. Neither direction
 * overwrites a `roundId` both sides already have — this hook doesn't resolve
 * edit conflicts, just fills gaps, mirroring `useWordCountRounds`'s exact
 * merge rule.
 *
 * A deleted pairing waits in `accountDeletes` (persisted in `localStorage`)
 * until the account confirms its `DELETE`: the merge doesn't adopt it back and
 * sends the delete again, so a delete made during the merge, or one that
 * failed, isn't undone by this or a later page load. Saving the round's
 * pairing again cancels it, on this device or, going by `updatedAt`, another.
 *
 * @module hooks/useRoundPairings
 */

import { useCallback, useEffect, useState } from "react";
import { createAccountDeleteQueue } from "@debate-ai/research-evidence/src/account-sync/account-delete-queue";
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
  listSavedRoundPairings,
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
const accountDeletes = createAccountDeleteQueue(PENDING_ROUND_PAIRING_DELETES_KEY, (roundId) =>
  deleteSavedRoundPairingFromAccount(roundId),
);

/** Merges the account's synced pairings into local storage once per page load. Resolves to whether local storage changed. */
function ensureRemoteMerged(): Promise<boolean> {
  if (!remoteMergePromise) {
    remoteMergePromise = listSavedRoundPairings()
      .then((accountRecords) => {
        if (accountRecords === null) {
          accountDeletes.markSignedOut();
          return false;
        }
        remoteAvailable = true;
        // One deleted here is never adopted back; it is deleted from the account instead.
        const remoteRecords = accountDeletes.applyToMerge(
          accountRecords,
          (record) => record.roundId,
          (record) => record.updatedAt,
        );

        const localRecords = buildRoundPairingsPanelView();
        const localIds = new Set(localRecords.map((record) => record.roundId));
        const remoteIds = new Set(remoteRecords.map((record) => record.roundId));

        let changed = false;
        for (const remote of remoteRecords) {
          if (!localIds.has(remote.roundId)) {
            adoptRoundPairing(remote);
            changed = true;
          }
        }
        for (const local of localRecords) {
          if (!remoteIds.has(local.roundId)) {
            saveRoundPairingToAccount(local).catch(() => {
              // Best-effort — this pairing stays local-only until a later
              // successful sync (e.g. the next save/mount).
            });
          }
        }
        return changed;
      })
      .catch(() => false);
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
    ensureRemoteMerged().then((changed) => {
      setSynced(remoteAvailable);
      setSettled(true);
      if (changed) setPairings(buildRoundPairingsPanelView());
    });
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
    setPairings(buildRoundPairingsPanelView());
    if (remoteAvailable) {
      // The stamped copy: another device compares its `updatedAt` with a pending delete.
      saveRoundPairingToAccount(getRoundPairing(record.roundId) ?? record).catch(() => {
        // Best-effort — the pairing is already saved locally above.
      });
    }
  }, []);

  const deletePairing = useCallback((roundId: string) => {
    deleteRoundPairing(roundId);
    setPairings(buildRoundPairingsPanelView());
    accountDeletes.request([roundId], Date.now());
  }, []);

  return { pairings, settled, synced, savePairing, deletePairing };
}
