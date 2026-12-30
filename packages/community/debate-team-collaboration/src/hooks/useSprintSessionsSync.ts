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
 * Three guards keep the merge honest:
 * - A cancelled session waits in `accountDeletes` (persisted in `localStorage`)
 *   until the account confirms the `DELETE`. The merge never adopts a waiting id
 *   back, and sends its `DELETE` (again). That covers a cancel made while the
 *   merge is in flight and one whose `DELETE` failed before a reload; either
 *   used to reappear. Each waits for the account it was made on, not whoever
 *   signs in next. Only a browser already known to be signed out doesn't record
 *   cancels.
 * - Account rows that fail `isValidSprintSession` are skipped, and a body that
 *   isn't a list counts as a failed merge, so one bad row no longer throws the
 *   whole merge away (or gets adopted and renders as "Invalid Date").
 * - The ids the account held at this browser's last merge are remembered per
 *   account (`account-sync/synced-id-baseline.ts`). A local session that was in
 *   the account then and is gone now was cancelled on another device: it is
 *   dropped here. It used to be pushed back up, undoing the cancel everywhere.
 *
 * A cancel the account hasn't taken is also reported (`deleteFailures`), whether
 * its `DELETE` failed or the account couldn't be loaded at all. Retrying the
 * second kind loads and merges the account again.
 *
 * @module hooks/useSprintSessionsSync
 */

import { useCallback, useEffect, useState } from "react";
import {
  createAccountDeleteQueue,
  type AccountDeleteFailures,
} from "@debate-ai/research-evidence/src/account-sync/account-delete-queue";
import {
  lastSyncedAccountId,
  readSyncedIdBaseline,
  SYNCED_ID_BASELINE_KEY,
  writeSyncedIdBaseline,
} from "@debate-ai/research-evidence/src/account-sync/synced-id-baseline";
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
import type { SprintSession } from "../lib/team-collaboration-mode";

/** `localStorage` key for the cancelled sessions the account hasn't confirmed removing yet. */
export const PENDING_SPRINT_SESSION_DELETES_KEY = "sprintSessions:pendingAccountDeletes";

// Module-level (not per-hook-instance) so multiple mounts of this hook in
// one page load share one account fetch and one "is this browser signed
// in" flag, rather than each firing its own GET on mount.
let remoteAvailable = false;
let remoteMergePromise: Promise<boolean> | null = null;
// The account this page load merged with, or null when the answer didn't name one.
let mergedAccountId: string | null = null;
const accountDeletes = createAccountDeleteQueue(
  PENDING_SPRINT_SESSION_DELETES_KEY,
  (id) => deleteSavedSprintSessionFromAccount(id),
  lastSyncedAccountId,
);
// Retrying cancels after a failed account load loads it again.
accountDeletes.onReload(() => {
  remoteMergePromise = null;
});

/** This tool's entry in the shared per-account baseline of ids the account holds. */
const BASELINE_COLLECTION = "sprintSessions";

/** The stored baseline as it is right now, or null when there is none or storage is out of reach. */
function snapshotBaseline(): string | null {
  try {
    return localStorage.getItem(SYNCED_ID_BASELINE_KEY);
  } catch {
    return null;
  }
}

/** Saves a session to the account and, once it's there, remembers that the account holds it. Best-effort: on failure the session stays local-only and the next page load pushes it again. */
function sendAccountSave(session: SprintSession): void {
  const accountId = mergedAccountId;
  saveSprintSessionToAccount(session).then(
    () => {
      if (!accountId) return;
      // Null when another tab has since merged a different account: leave that one alone.
      const held = readSyncedIdBaseline(accountId, BASELINE_COLLECTION);
      if (held) writeSyncedIdBaseline(accountId, BASELINE_COLLECTION, held.add(session.id));
    },
    () => {},
  );
}

/** Merges the account's synced sessions into local storage once per page load. Resolves to whether local storage changed. */
function ensureRemoteMerged(): Promise<boolean> {
  if (!remoteMergePromise) {
    // Read before asking: a session another tab saves while the account is
    // answering is in the later baseline but not in the answer, and would look
    // cancelled elsewhere.
    const baselineBefore = snapshotBaseline();
    remoteMergePromise = listSavedSprintSessions()
      .then((answer) => {
        if (answer === null) {
          // Pending deletes stay: an expired login shouldn't undo a cancel.
          accountDeletes.markSignedOut();
          return false;
        }
        const { sessions: rows, accountId } = answer;
        if (!Array.isArray(rows)) throw new Error("Unexpected sprint sessions response.");
        const remoteSessions = rows.filter(isValidSprintSession);
        remoteAvailable = true;
        mergedAccountId = accountId;

        const localSessions = listSprintSessions();
        const localIds = new Set(localSessions.map((session) => session.id));
        const remoteIds = new Set(remoteSessions.map((session) => session.id));

        // One cancelled here is never adopted back; it is deleted from the account instead.
        const adoptable = accountDeletes.applyToMerge(remoteSessions, (session) => session.id, { accountId });

        let changed = false;
        for (const remote of adoptable) {
          if (!localIds.has(remote.id)) {
            adoptSprintSession(remote);
            changed = true;
          }
        }
        const heldBefore = accountId
          ? readSyncedIdBaseline(accountId, BASELINE_COLLECTION, { getItem: () => baselineBefore })
          : null;
        // Before the pushes below, which add to it as they land.
        if (accountId) writeSyncedIdBaseline(accountId, BASELINE_COLLECTION, remoteIds);
        // A malformed row is still a row: its session wasn't cancelled.
        const rowIds = new Set(rows.map((row) => (row as Partial<SprintSession> | null)?.id));
        for (const local of localSessions) {
          if (remoteIds.has(local.id)) continue;
          if (heldBefore?.has(local.id) && !rowIds.has(local.id)) {
            deleteSprintSession(local.id);
            changed = true;
          } else {
            sendAccountSave(local);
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

export interface UseSprintSessionsSyncResult {
  /** Every persisted sprint session, across all topics. `[]` until the initial local read (and, if signed in, account merge) completes. */
  sessions: SprintSession[];
  /** Whether this browser is signed in and syncing sessions to the account. */
  synced: boolean;
  /** True once the local read and the one-time account merge (or its failure, signed out) have finished — so a missing linked session can be told apart from one still arriving. */
  loaded: boolean;
  scheduleSession: (session: SprintSession) => void;
  cancelSession: (id: string) => void;
  /** Cancels the account hasn't taken, for `AccountDeleteFailuresNotice`. */
  deleteFailures: AccountDeleteFailures;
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

  useEffect(() => {
    setSessions(listSprintSessions());
    const mergeAccount = () => {
      ensureRemoteMerged().then((changed) => {
        setSynced(remoteAvailable);
        if (changed) setSessions(listSprintSessions());
        setLoaded(true);
      });
    };
    mergeAccount();
    return accountDeletes.onReload(mergeAccount);
  }, []);

  const scheduleSession = useCallback((session: SprintSession) => {
    saveSprintSession(session);
    setSessions(listSprintSessions());
    // Best-effort — the session is already saved locally above, matching
    // useDailyBestCardComments's "local apply is never blocked by a sync
    // failure" convention.
    if (remoteAvailable) sendAccountSave(session);
  }, []);

  const cancelSession = useCallback((id: string) => {
    deleteSprintSession(id);
    setSessions(listSprintSessions());
    accountDeletes.request([id]);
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
    deleteFailures: accountDeletes.failures,
    refreshSessions,
  };
}
