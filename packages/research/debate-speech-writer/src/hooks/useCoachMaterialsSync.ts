"use client";

/**
 * @fileoverview Account-synced coach materials — TODO.md idea #8
 * ("Video-Lecture-Training Coach AI")'s "Account sync for coach materials
 * (and their version history)" follow-up: both were purely per-browser
 * localStorage, unlike most other panels in this repo.
 *
 * Local-first, like `debate-round`'s `useRoundPairings`:
 * `CoachMaterialsPanel` (the sole consumer) keeps reading/writing
 * localStorage directly through `state/coachMaterials.ts`'s existing
 * read helpers (`buildCoachMaterialLibraryFromStore`,
 * `listCoachMaterialTagsFromStore`, `listVersionsForMaterial`), which stay
 * fully usable signed out. This hook only wraps the *mutation* path
 * (`saveMaterial`/`deleteMaterial`) with a best-effort account push, and
 * runs a one-time cross-device merge on mount (deduped across instances via
 * module-level state, mirroring `useRoundPairings`) that reconciles local
 * and remote materials *and* their version history — merged by each
 * record's own id: a remote record with no local counterpart is adopted
 * locally, and a local-only record (saved before this feature existed, or
 * saved offline) is best-effort pushed up.
 *
 * A material both sides hold with different contents or reviews is settled by
 * `state/coachMaterialMerge.ts`: an edit or review made on another device is
 * taken here, and one made here that never reached the account is sent again.
 * Text that loses is kept as a version, so History can restore it. This needs
 * the answer to name its account; without that the merge only fills gaps.
 *
 * A deleted material's id waits in `accountDeletes` (persisted in
 * `localStorage`) until the account confirms its `DELETE`. The merge adopts
 * neither a pending material nor its versions, and sends the delete again, so
 * a delete made while the merge is in flight, or one whose request failed,
 * isn't undone by this or a later page load. Only the material's id is kept:
 * the account's material `DELETE` removes its versions too. A browser known
 * to be signed out records nothing: it has no account copy. Each waiting
 * delete belongs to the account it was made on, so signing in to another
 * account on this browser neither sends nor forgets it.
 *
 * A material `DELETE` that fails, or can't be sent because the account couldn't
 * be loaded, is also reported (`deleteFailures`) until a retry succeeds, the
 * material is saved again, or the user dismisses the notice. Dismissing only
 * hides it; the id is still pending. After a failed load, a retry loads and
 * merges the account again.
 *
 * A material deleted on another device is dropped here instead of being pushed
 * back up. The ids the account held at this browser's last merge are remembered
 * per account (`account-sync/synced-id-baseline.ts`); a local material that was
 * in the account then and is gone now was deleted elsewhere. An id is
 * remembered only while this browser's copy is known to have reached the
 * account, so an edit that never got there is pushed, not dropped.
 *
 * @module hooks/useCoachMaterialsSync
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
  adoptCoachMaterial,
  deleteCoachMaterial,
  getCoachMaterial,
  listCoachMaterials,
  saveCoachMaterial,
  setCoachMaterialReviewStatus,
} from "../state/coachMaterials";
import type { CoachMaterial, CoachMaterialStatus } from "../coach/team-coach-materials";
import { hasSameContent, isSameMaterial, pickCoachMaterial } from "../state/coachMaterialMerge";
import {
  adoptMaterialVersion,
  appendMaterialVersion,
  listAllCoachMaterialVersions,
  listVersionsForMaterial,
} from "../state/coachMaterialVersions";
import {
  deleteSavedCoachMaterialFromAccount,
  loadSavedCoachMaterials,
  saveCoachMaterialToAccount,
} from "../coach/coach-materials-client";
import {
  deleteSavedCoachMaterialVersionFromAccount,
  listSavedCoachMaterialVersions,
  saveCoachMaterialVersionToAccount,
} from "../coach/coach-material-versions-client";

/** `localStorage` key for the deleted materials the account hasn't confirmed removing yet. */
export const PENDING_COACH_MATERIAL_DELETES_KEY = "coachMaterials:pendingAccountDeletes";

// Module-level (not per-hook-instance) so multiple mounts of this hook in
// one page load share one pair of account fetches and one "is this browser
// signed in" flag, rather than each firing its own GET on mount.
let remoteAvailable = false;
let remoteMergePromise: Promise<boolean> | null = null;
const accountDeletes = createAccountDeleteQueue(
  PENDING_COACH_MATERIAL_DELETES_KEY,
  (id) => deleteSavedCoachMaterialFromAccount(id),
  lastSyncedAccountId,
);
// Retrying deletes after a failed account load loads it again.
accountDeletes.onReload(() => {
  remoteMergePromise = null;
});
/** The account this page load merged with, or null when the answer didn't name one. */
let mergedAccountId: string | null = null;
/** This tool's entry in the shared per-account baseline of ids the account holds. */
const BASELINE_COLLECTION = "coachMaterials";
/** Kept beside it: the ids whose content was saved here and isn't known to have reached the account. */
const UNSENT_EDITS_COLLECTION = "coachMaterials:unsentEdits";

/** The stored baseline as it is right now, or null when there is none or storage is out of reach. */
function snapshotBaseline(): string | null {
  try {
    return localStorage.getItem(SYNCED_ID_BASELINE_KEY);
  } catch {
    return null;
  }
}

/** Remembers that `id`'s content was just saved here, until the account has it. */
function markUnsentEdit(id: string): void {
  const accountId = lastSyncedAccountId();
  if (!accountId) return; // Never synced: there is no account copy to be ahead of.
  const edits = readSyncedIdBaseline(accountId, UNSENT_EDITS_COLLECTION) ?? new Set<string>();
  writeSyncedIdBaseline(accountId, UNSENT_EDITS_COLLECTION, edits.add(id));
}

/** Keeps the content of a copy about to be replaced as a version, unless the history already has it. */
function keepInHistory(replaced: CoachMaterial, winner: CoachMaterial): void {
  if (hasSameContent(replaced, winner)) return;
  if (listVersionsForMaterial(replaced.id).some((version) => hasSameContent(version, replaced))) return;
  appendMaterialVersion(replaced);
}

/** Saves a material to the account and, once it's there, remembers that the account holds it. Best-effort: on failure the material stays local-only. */
function sendMaterialSave(material: CoachMaterial): void {
  const accountId = mergedAccountId;
  saveCoachMaterialToAccount(material).then(
    () => {
      if (!accountId) return;
      // Edited or deleted here since: that change's own request settles it.
      const local = getCoachMaterial(material.id);
      if (!local || !isSameMaterial(local, material)) return;
      forgetSyncedId(UNSENT_EDITS_COLLECTION, material.id);
      // Null when another tab has since merged a different account: leave that one alone.
      const held = readSyncedIdBaseline(accountId, BASELINE_COLLECTION);
      if (held) writeSyncedIdBaseline(accountId, BASELINE_COLLECTION, held.add(material.id));
    },
    () => {},
  );
}

/** Merges the account's synced materials and version history into local storage once per page load. Resolves to whether local storage changed. */
function ensureRemoteMerged(): Promise<boolean> {
  if (!remoteMergePromise) {
    // Read before asking: a material another tab saves while the account is
    // answering is in the later baseline but not in the answer, and would look
    // deleted elsewhere.
    const baselineBefore = snapshotBaseline();
    // Likewise, a copy another tab changes meanwhile is newer than the answer.
    const localBefore = new Map(listCoachMaterials().map((material) => [material.id, material]));
    remoteMergePromise = Promise.all([loadSavedCoachMaterials(), listSavedCoachMaterialVersions()])
      .then(([answer, remoteVersionsOrNull]) => {
        if (answer === null) {
          accountDeletes.markSignedOut();
          return false;
        }
        const { materials: accountMaterials, accountId } = answer;
        remoteAvailable = true;
        mergedAccountId = accountId;
        // One deleted here is never adopted back; it is deleted from the account instead.
        const remoteMaterials = accountDeletes.applyToMerge(accountMaterials, (material) => material.id, { accountId });

        // Still here though this account is deleting it: adopted from another account
        // that used this browser. Pushing it back up would undo the delete.
        const kept = new Set(remoteMaterials);
        const deleting = new Set(accountMaterials.filter((m) => !kept.has(m)).map((m) => m.id));
        const readopted = accountId ? listCoachMaterials().filter((m) => deleting.has(m.id)) : [];
        for (const material of readopted) deleteCoachMaterial(material.id);

        let changed = readopted.length > 0;

        const localMaterials = listCoachMaterials();
        const localById = new Map(localMaterials.map((material) => [material.id, material]));
        const remoteMaterialIds = new Set(remoteMaterials.map((material) => material.id));
        // In the baseline before the request and still in it: an edit made
        // while the account was answering takes its id out.
        const heldBefore = accountId
          ? readSyncedIdBaseline(accountId, BASELINE_COLLECTION, { getItem: () => baselineBefore })
          : null;
        const heldNow = accountId ? readSyncedIdBaseline(accountId, BASELINE_COLLECTION) : null;
        const wasHeld = (id: string) => Boolean(heldBefore?.has(id) && heldNow?.has(id));
        for (const remote of remoteMaterials) {
          if (!localById.has(remote.id)) {
            adoptCoachMaterial(remote);
            changed = true;
          }
        }
        const unsaved: CoachMaterial[] = [];
        for (const local of localMaterials) {
          if (remoteMaterialIds.has(local.id)) continue;
          if (wasHeld(local.id)) {
            deleteCoachMaterial(local.id); // Its versions go too.
            changed = true;
          } else {
            unsaved.push(local);
          }
        }

        const remoteVersions = remoteVersionsOrNull ?? [];
        const localVersionIds = new Set(listAllCoachMaterialVersions().map((version) => version.id));
        const remoteVersionIds = new Set(remoteVersions.map((version) => version.id));
        // Not those of a material just deleted, here or on another device.
        const materialIds = new Set(listCoachMaterials().map((material) => material.id));
        for (const remote of remoteVersions) {
          if (!localVersionIds.has(remote.id) && materialIds.has(remote.materialId)) {
            adoptMaterialVersion(remote);
            changed = true;
          }
        }

        if (accountId) {
          // After the account's versions are in: one may already hold the text about to be replaced.
          const unsentEdits = readSyncedIdBaseline(accountId, UNSENT_EDITS_COLLECTION);
          for (const remote of remoteMaterials) {
            const local = localById.get(remote.id);
            if (!local) continue;
            const before = localBefore.get(remote.id);
            const pick = pickCoachMaterial(local, remote, {
              synced: wasHeld(remote.id),
              // The second half covers a browser's first merge, when there is no account to file the edit under yet.
              edited: Boolean(unsentEdits?.has(remote.id) || (before && !hasSameContent(before, local))),
            });
            if (pick === "local") {
              keepInHistory(remote, local);
              unsaved.push(local);
              changed = true;
              continue;
            }
            if (pick === "account") {
              // Changed since the account was asked: the answer may be the older copy. The next page load settles it.
              if (!before || !isSameMaterial(before, local)) continue;
              keepInHistory(local, remote);
              adoptCoachMaterial(remote);
              changed = true;
            }
            forgetSyncedId(UNSENT_EDITS_COLLECTION, remote.id);
          }

          // Leaves out a material whose copy here still differs and wasn't known
          // to be in the account: it is a change that hasn't got there yet.
          const held = remoteMaterials.filter((remote) => {
            const local = getCoachMaterial(remote.id);
            return !local || wasHeld(remote.id) || isSameMaterial(local, remote);
          });
          writeSyncedIdBaseline(accountId, BASELINE_COLLECTION, held.map((material) => material.id));
        }
        // After the baseline is written, which they add to as they land.
        for (const local of unsaved) sendMaterialSave(local);
        for (const local of listAllCoachMaterialVersions()) {
          if (!remoteVersionIds.has(local.id)) {
            saveCoachMaterialVersionToAccount(local).catch(() => {
              // Best-effort, same as the materials loop above.
            });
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

export type UseCoachMaterialsSyncResult = {
  /** Whether this browser is signed in and syncing coach materials to the account. */
  synced: boolean;
  /** `true` once the initial mount merge (if any) has settled — a caller should refresh its own local-store-derived view when this flips to `true`. */
  ready: boolean;
  /** How many account merges have settled on this mount. A delete retry after a failed load runs another, so refresh the view whenever this changes. */
  mergeCount: number;
  /** Saves a material locally and, when signed in, best-effort syncs it — and any version snapshot the save created — to the account. */
  saveMaterial: (material: CoachMaterial) => void;
  /** Deletes a material locally and, unless signed out, removes it — and its whole version history — from the account too, reporting it in `deleteFailures` and trying again on the next page load if that fails. */
  deleteMaterial: (id: string) => void;
  /** Deletes the account hasn't taken, for `AccountDeleteFailuresNotice`. */
  deleteFailures: AccountDeleteFailures;
  /**
   * Records a review decision (approve/reject) on a material locally and,
   * when signed in, best-effort syncs the updated record to the account.
   * A no-op if `id` isn't a stored material.
   */
  reviewMaterial: (
    id: string,
    status: Extract<CoachMaterialStatus, "approved" | "rejected">,
    reviewerId: string,
    note?: string,
  ) => void;
};

/**
 * Wraps `state/coachMaterials.ts`'s mutation path with account sync. See
 * the module doc above for why this hook doesn't own the panel's rendered
 * list state itself.
 */
export function useCoachMaterialsSync(): UseCoachMaterialsSyncResult {
  const [synced, setSynced] = useState(remoteAvailable);
  const [mergeCount, setMergeCount] = useState(0);

  useEffect(() => {
    const mergeAccount = () => {
      ensureRemoteMerged().then(() => {
        setSynced(remoteAvailable);
        setMergeCount((count) => count + 1);
      });
    };
    mergeAccount();
    return accountDeletes.onReload(mergeAccount);
  }, []);

  const saveMaterial = useCallback((material: CoachMaterial) => {
    const { version } = saveCoachMaterial(material);
    // Saved again (e.g. restored from a version open in another tab): it's no longer deleted.
    accountDeletes.cancel(material.id);
    forgetSyncedId(BASELINE_COLLECTION, material.id);
    markUnsentEdit(material.id);
    if (remoteAvailable) {
      // Best-effort — the material is already saved locally above,
      // matching useRoundPairings's "local apply is never blocked by a
      // sync failure" convention.
      sendMaterialSave(material);
      if (version) {
        saveCoachMaterialVersionToAccount(version).catch(() => {
          // Best-effort, same as above.
        });
      }
    }
  }, []);

  const deleteMaterial = useCallback((id: string) => {
    const removedVersionIds = deleteCoachMaterial(id);
    accountDeletes.request([id]);
    forgetSyncedId(UNSENT_EDITS_COLLECTION, id);
    if (remoteAvailable) {
      for (const versionId of removedVersionIds) {
        deleteSavedCoachMaterialVersionFromAccount(versionId).catch(() => {
          // Best-effort — the version is already gone locally either way.
        });
      }
    }
  }, []);

  const reviewMaterial = useCallback(
    (
      id: string,
      status: Extract<CoachMaterialStatus, "approved" | "rejected">,
      reviewerId: string,
      note?: string,
    ) => {
      const updated = setCoachMaterialReviewStatus(id, status, reviewerId, note);
      if (!updated) return;
      forgetSyncedId(BASELINE_COLLECTION, id);
      // Best-effort, same as saveMaterial above.
      if (remoteAvailable) sendMaterialSave(updated);
    },
    [],
  );

  return {
    synced,
    ready: mergeCount > 0,
    mergeCount,
    saveMaterial,
    deleteMaterial,
    deleteFailures: accountDeletes.failures,
    reviewMaterial,
  };
}
