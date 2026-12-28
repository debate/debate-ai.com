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
 * saved offline) is best-effort pushed up. Neither direction overwrites an
 * id both sides already have — this hook doesn't resolve edit conflicts,
 * just fills gaps, mirroring `useRoundPairings`/`useWordCountRounds`'s exact
 * merge rule.
 *
 * A deleted material's id waits in `pendingDeletes` (persisted in
 * `localStorage`) until the account confirms its `DELETE`. The merge adopts
 * neither a pending material nor its versions, and sends the delete again, so
 * a delete made while the merge is in flight, or one whose request failed,
 * isn't undone by this or a later page load. Only the material's id is kept:
 * the account's material `DELETE` removes its versions too. A browser known
 * to be signed out records nothing: it has no account copy.
 *
 * A material `DELETE` that fails is also reported (`failedDeleteCount`) until a
 * retry succeeds, the material is saved again, or the user dismisses the
 * notice. Dismissing only hides it; the id is still pending.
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

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { createFailedAccountDeletes } from "@debate-ai/research-evidence/src/account-sync/failed-account-deletes";
import { createPendingAccountDeletes } from "@debate-ai/research-evidence/src/account-sync/pending-account-deletes";
import {
  forgetSyncedId,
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
import { adoptMaterialVersion, listAllCoachMaterialVersions } from "../state/coachMaterialVersions";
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
/** True once the account answered that nobody is signed in. */
let signedOut = false;
const pendingDeletes = createPendingAccountDeletes(PENDING_COACH_MATERIAL_DELETES_KEY);
const failedDeletes = createFailedAccountDeletes();
/** The account this page load merged with, or null when the answer didn't name one. */
let mergedAccountId: string | null = null;
/** This tool's entry in the shared per-account baseline of ids the account holds. */
const BASELINE_COLLECTION = "coachMaterials";

/** The stored baseline as it is right now, or null when there is none or storage is out of reach. */
function snapshotBaseline(): string | null {
  try {
    return localStorage.getItem(SYNCED_ID_BASELINE_KEY);
  } catch {
    return null;
  }
}

/** Whether two copies of a material hold the same content. The account mixes its row's `updatedAt` into the ones it lists. */
function sameMaterial(a: CoachMaterial, b: CoachMaterial): boolean {
  const content = (material: CoachMaterial) => JSON.stringify({ ...material, updatedAt: undefined });
  return content(a) === content(b);
}

/** Saves a material to the account and, once it's there, remembers that the account holds it. Best-effort: on failure the material stays local-only. */
function sendMaterialSave(material: CoachMaterial): void {
  const accountId = mergedAccountId;
  saveCoachMaterialToAccount(material).then(
    () => {
      if (!accountId) return;
      // Edited or deleted here since: that change's own request settles it.
      const local = getCoachMaterial(material.id);
      if (!local || !sameMaterial(local, material)) return;
      // Null when another tab has since merged a different account: leave that one alone.
      const held = readSyncedIdBaseline(accountId, BASELINE_COLLECTION);
      if (held) writeSyncedIdBaseline(accountId, BASELINE_COLLECTION, held.add(material.id));
    },
    () => {},
  );
}

/** Deletes a material (and, server-side, its versions) from the account; a failed one is reported, and stays pending for a retry or the next page load's merge. */
function sendMaterialDelete(id: string): void {
  deleteSavedCoachMaterialFromAccount(id)
    .then(() => pendingDeletes.delete(id))
    .catch(() => {
      // Still pending, unless it was saved again meanwhile. The material is already gone locally either way.
      if (pendingDeletes.has(id)) failedDeletes.add(id);
    });
}

/** Sends the failed deletes again. The notice clears meanwhile; any that fail again bring it back. */
function retryFailedDeletes(): void {
  for (const id of failedDeletes.clear()) {
    // Another tab may have got this one through since.
    if (pendingDeletes.has(id)) sendMaterialDelete(id);
  }
}

function dismissFailedDeletes(): void {
  failedDeletes.clear();
}

/** Merges the account's synced materials and version history into local storage once per page load. Resolves to whether local storage changed. */
function ensureRemoteMerged(): Promise<boolean> {
  if (!remoteMergePromise) {
    // Read before asking: a material another tab saves while the account is
    // answering is in the later baseline but not in the answer, and would look
    // deleted elsewhere.
    const baselineBefore = snapshotBaseline();
    remoteMergePromise = Promise.all([loadSavedCoachMaterials(), listSavedCoachMaterialVersions()])
      .then(([answer, remoteVersionsOrNull]) => {
        if (answer === null) {
          signedOut = true;
          return false;
        }
        const { materials: remoteMaterials, accountId } = answer;
        remoteAvailable = true;
        mergedAccountId = accountId;

        let changed = false;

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
        const deleting = new Set(pendingDeletes.values());
        for (const remote of remoteMaterials) {
          if (!localById.has(remote.id) && !deleting.has(remote.id)) {
            adoptCoachMaterial(remote);
            changed = true;
          }
        }
        const deletedElsewhere = new Set<string>();
        const unsaved: CoachMaterial[] = [];
        for (const local of localMaterials) {
          if (remoteMaterialIds.has(local.id)) continue;
          if (wasHeld(local.id)) {
            deleteCoachMaterial(local.id); // Its versions go too.
            deletedElsewhere.add(local.id);
            changed = true;
          } else {
            unsaved.push(local);
          }
        }
        if (accountId) {
          // Leaves out a material whose copy here differs and wasn't known to
          // be in the account: it may be an edit that never got there.
          const held = remoteMaterials.filter((remote) => {
            const local = localById.get(remote.id);
            return !local || wasHeld(remote.id) || sameMaterial(local, remote);
          });
          writeSyncedIdBaseline(accountId, BASELINE_COLLECTION, held.map((material) => material.id));
        }
        // After the baseline is written, which they add to as they land.
        for (const local of unsaved) sendMaterialSave(local);

        const remoteVersions = remoteVersionsOrNull ?? [];
        const localVersions = listAllCoachMaterialVersions();
        const localVersionIds = new Set(localVersions.map((version) => version.id));
        const remoteVersionIds = new Set(remoteVersions.map((version) => version.id));
        for (const remote of remoteVersions) {
          if (
            !localVersionIds.has(remote.id) &&
            !deleting.has(remote.materialId) &&
            !deletedElsewhere.has(remote.materialId)
          ) {
            adoptMaterialVersion(remote);
            changed = true;
          }
        }
        for (const local of localVersions) {
          if (!remoteVersionIds.has(local.id)) {
            saveCoachMaterialVersionToAccount(local).catch(() => {
              // Best-effort, same as the materials loop above.
            });
          }
        }

        for (const id of deleting) sendMaterialDelete(id);

        return changed;
      })
      .catch(() => false);
  }
  return remoteMergePromise;
}

export type UseCoachMaterialsSyncResult = {
  /** Whether this browser is signed in and syncing coach materials to the account. */
  synced: boolean;
  /** `true` once the initial mount merge (if any) has settled — a caller should refresh its own local-store-derived view when this flips to `true`. */
  ready: boolean;
  /** Saves a material locally and, when signed in, best-effort syncs it — and any version snapshot the save created — to the account. */
  saveMaterial: (material: CoachMaterial) => void;
  /** Deletes a material locally and, unless signed out, removes it — and its whole version history — from the account too, reporting it in `failedDeleteCount` and trying again on the next page load if that fails. */
  deleteMaterial: (id: string) => void;
  /** How many deleted materials the account failed to delete; `0` when there is nothing to report. */
  failedDeleteCount: number;
  /** Sends the failed account deletes again. */
  retryFailedDeletes: () => void;
  /** Hides the failure. The deletes are still sent again on the next page load. */
  dismissFailedDeletes: () => void;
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
  const [ready, setReady] = useState(false);
  const failedDeleteCount = useSyncExternalStore(failedDeletes.subscribe, failedDeletes.count, () => 0);

  useEffect(() => {
    ensureRemoteMerged().then(() => {
      setSynced(remoteAvailable);
      setReady(true);
    });
  }, []);

  const saveMaterial = useCallback((material: CoachMaterial) => {
    const { version } = saveCoachMaterial(material);
    // Saved again (e.g. restored from a version open in another tab): it's no longer deleted.
    pendingDeletes.delete(material.id);
    failedDeletes.delete(material.id);
    forgetSyncedId(BASELINE_COLLECTION, material.id);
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
    if (!signedOut) pendingDeletes.add([id]);
    // Before the merge has answered, the id is only recorded: the merge sends its delete.
    if (remoteAvailable) {
      sendMaterialDelete(id);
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
    ready,
    saveMaterial,
    deleteMaterial,
    failedDeleteCount,
    retryFailedDeletes,
    dismissFailedDeletes,
    reviewMaterial,
  };
}
