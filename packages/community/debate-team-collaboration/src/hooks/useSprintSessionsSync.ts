"use client";

/**
 * @fileoverview Account-synced scheduled sprint sessions — closes the "🤝
 * Team Collaboration Mode" bullet's "Scheduled sessions ... are ... local-
 * only (no account sync yet)" Known gap in TODO.md.
 *
 * Local-first, mirroring `debate-community`'s
 * `hooks/useDailyBestCardComments.ts`: `TopicSprintPanel` keeps reading/
 * writing `localStorage` through this hook, which stays fully usable signed
 * out. On mount, a one-time account merge (deduped across instances via a
 * module-level `remoteMergePromise`) reconciles local and remote sessions —
 * merged by each session's own `id`: a remote session with no local
 * counterpart is adopted locally (`adoptSprintSession`), and a local-only
 * session (scheduled before this feature existed, or scheduled offline) is
 * best-effort pushed up. Neither direction ever overwrites an `id` both
 * sides already have — a session is scheduled once and only ever cancelled,
 * so there's nothing to reconcile beyond filling gaps.
 *
 * Two guards keep the merge honest:
 * - A cancelled session is remembered in `localStorage`
 *   (`state/pendingSprintSessionDeletes.ts`) until the account confirms the
 *   `DELETE`. The merge never adopts a remembered id back, and sends its
 *   `DELETE` (again). That covers a cancel made while the merge is in flight
 *   and one whose `DELETE` failed before a reload; either used to reappear.
 *   Only a browser already known to be signed out doesn't record cancels.
 * - Account rows that fail `isValidSprintSession` are skipped, and a body that
 *   isn't a list counts as a failed merge, so one bad row no longer throws the
 *   whole merge away (or gets adopted and renders as "Invalid Date").
 *
 * A `DELETE` that fails is also reported (`failedDeleteCount`) until a retry
 * gets it through or the user dismisses the notice. Dismissing only hides it:
 * the id stays pending for the next page load's merge.
 *
 * @module hooks/useSprintSessionsSync
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { createFailedAccountDeletes } from "@debate-ai/research-evidence/src/account-sync/failed-account-deletes";
import {
  adoptSprintSession,
  deleteSprintSession,
  isValidSprintSession,
  listSprintSessions,
  saveSprintSession,
} from "../state/sprintSessions";
import {
  deleteSavedSprintSessionFromAccount,
  listSavedSprintSessions,
  saveSprintSessionToAccount,
} from "../lib/sprint-sessions-client";
import {
  addPendingSprintSessionDelete,
  listPendingSprintSessionDeletes,
  removePendingSprintSessionDelete,
} from "../state/pendingSprintSessionDeletes";
import type { SprintSession } from "../lib/team-collaboration-mode";

// Module-level (not per-hook-instance) so multiple mounts of this hook in
// one page load share one account fetch and one "is this browser signed
// in" flag, rather than each firing its own GET on mount.
let remoteAvailable = false;
let remoteMergePromise: Promise<boolean> | null = null;
let knownSignedOut = false;
const failedDeletes = createFailedAccountDeletes();

/** Deletes a session from the account. A failure is reported, and the id stays pending for a retry or the next page load's merge. */
function sendAccountDelete(id: string): void {
  deleteSavedSprintSessionFromAccount(id).then(
    () => removePendingSprintSessionDelete(id),
    () => {
      // Already cancelled locally. Another tab may have got the delete through meanwhile; then there's nothing to report.
      if (listPendingSprintSessionDeletes().includes(id)) failedDeletes.add(id);
    },
  );
}

/** Sends the failed deletes again. The notice clears meanwhile; any that fail again bring it back. */
function retryFailedDeletes(): void {
  const pending = new Set(listPendingSprintSessionDeletes());
  for (const id of failedDeletes.clear()) {
    // Another tab may have got this one through since.
    if (pending.has(id)) sendAccountDelete(id);
  }
}

function dismissFailedDeletes(): void {
  failedDeletes.clear();
}

/** Merges the account's synced sessions into local storage once per page load. Resolves to whether local storage changed. */
function ensureRemoteMerged(): Promise<boolean> {
  if (!remoteMergePromise) {
    remoteMergePromise = listSavedSprintSessions()
      .then((answer) => {
        if (answer === null) {
          // Pending deletes stay: an expired login shouldn't undo a cancel.
          knownSignedOut = true;
          return false;
        }
        if (!Array.isArray(answer)) throw new Error("Unexpected sprint sessions response.");
        const remoteSessions = answer.filter(isValidSprintSession);
        remoteAvailable = true;

        const localSessions = listSprintSessions();
        const localIds = new Set(localSessions.map((session) => session.id));
        const remoteIds = new Set(remoteSessions.map((session) => session.id));

        const cancelledIds = new Set(listPendingSprintSessionDeletes());
        for (const id of cancelledIds) {
          if (remoteIds.has(id)) sendAccountDelete(id);
          else removePendingSprintSessionDelete(id);
        }

        let changed = false;
        for (const remote of remoteSessions) {
          if (!localIds.has(remote.id) && !cancelledIds.has(remote.id)) {
            adoptSprintSession(remote);
            changed = true;
          }
        }
        for (const local of localSessions) {
          if (!remoteIds.has(local.id)) {
            saveSprintSessionToAccount(local).catch(() => {
              // Best-effort — this session stays local-only until a later
              // successful sync (e.g. the next schedule/mount).
            });
          }
        }
        return changed;
      })
      .catch(() => false);
  }
  return remoteMergePromise;
}

export interface UseSprintSessionsSyncResult {
  /** Every persisted sprint session, across all topics. `[]` until the initial local read (and, if signed in, account merge) completes. */
  sessions: SprintSession[];
  /** Whether this browser is signed in and syncing sessions to the account. */
  synced: boolean;
  /** True once the local read and the one-time account merge (or its failure, signed out) have finished — so a missing linked session can be told apart from one still arriving. */
  loaded: boolean;
  scheduleSession: (session: SprintSession) => void;
  cancelSession: (id: string) => void;
  /** How many cancelled sessions the account failed to delete; `0` when there is nothing to report. */
  failedDeleteCount: number;
  /** Sends the failed account deletes again. */
  retryFailedDeletes: () => void;
  /** Hides the failure. The deletes are still sent again on the next page load. */
  dismissFailedDeletes: () => void;
  /** Re-reads the local store — for cross-tab `storage`-event refreshes, where another tab already wrote the change. */
  refreshSessions: () => void;
}

/**
 * Binds the current user's scheduled sprint sessions: local-first state
 * (`state/sprintSessions.ts`), merged with and best-effort synced to the
 * account when signed in.
 */
export function useSprintSessionsSync(): UseSprintSessionsSyncResult {
  const [sessions, setSessions] = useState<SprintSession[]>([]);
  const [synced, setSynced] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const failedDeleteCount = useSyncExternalStore(failedDeletes.subscribe, failedDeletes.count, () => 0);

  useEffect(() => {
    setSessions(listSprintSessions());
    ensureRemoteMerged().then((changed) => {
      setSynced(remoteAvailable);
      if (changed) setSessions(listSprintSessions());
      setLoaded(true);
    });
  }, []);

  const scheduleSession = useCallback((session: SprintSession) => {
    saveSprintSession(session);
    setSessions(listSprintSessions());
    if (remoteAvailable) {
      saveSprintSessionToAccount(session).catch(() => {
        // Best-effort — the session is already saved locally above, matching
        // useDailyBestCardComments's "local apply is never blocked by a sync
        // failure" convention.
      });
    }
  }, []);

  const cancelSession = useCallback((id: string) => {
    deleteSprintSession(id);
    setSessions(listSprintSessions());
    if (!knownSignedOut) addPendingSprintSessionDelete(id);
    if (remoteAvailable) sendAccountDelete(id);
  }, []);

  const refreshSessions = useCallback(() => {
    setSessions(listSprintSessions());
  }, []);

  return {
    sessions,
    synced,
    loaded,
    scheduleSession,
    cancelSession,
    failedDeleteCount,
    retryFailedDeletes,
    dismissFailedDeletes,
    refreshSessions,
  };
}
