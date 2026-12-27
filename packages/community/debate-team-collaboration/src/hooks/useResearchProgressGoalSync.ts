"use client";

/**
 * @fileoverview Account sync for a signed-in visitor's personal
 * research-progress goal — the "account-syncing the goal across devices"
 * follow-up named under the "📈 Research Progress Tracking" bullet in
 * TODO.md. Wraps `state/researchProgressGoals.ts`'s existing local
 * (per-contributor-id, localStorage) goal store: local-first (works fully
 * signed out, mirroring every other synced field's hook in this repo), then
 * best-effort merges in the account's synced goal on mount and pushes every
 * `saveGoal`/`clearGoal` back to the account via the `/api/settings`
 * `researchProgressGoal` field, mirroring `useSavedArgumentCollections.ts`'s
 * split.
 *
 * A save or clear the account hasn't confirmed wins over the goal a load brings
 * back: the load then pushes the local goal (or the clear) instead of
 * overwriting it with the older value. That covers an edit made while the load
 * is in flight and, through `state/pendingResearchGoalChanges.ts`, one whose
 * save failed or never went out on an earlier visit.
 *
 * Saves go out one at a time and always carry the current local goal, so two
 * quick edits can't reach the account in the wrong order.
 *
 * `accountSave` says when a change hasn't reached the account. It is tried
 * again by `retryAccountSave`, with the next edit and when the browser comes
 * back online; if the account load itself failed, the load runs again first.
 *
 * Unlike that hook, this one is keyed by `contributorId` (the free-form id
 * `ResearchProgressPanel` highlights as "You", derived from the real signed-in
 * session by the caller — see `lib/session-identity.ts`) rather than holding
 * its own list: the account row itself is scoped to the real signed-in user
 * via `/api/settings`'s session check, so there is nothing to key by
 * remotely, but the *local* store this hook writes into still needs a
 * contributor id to file the merged goal under.
 *
 * @module hooks/useResearchProgressGoalSync
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearPendingResearchGoalChange,
  getPendingResearchGoalChange,
  markPendingResearchGoalChange,
} from "../state/pendingResearchGoalChanges";
import {
  clearGoalForContributor,
  getGoalForContributor,
  getPersistedGoalProgressForContributor,
  setGoalForContributor,
} from "../state/researchProgressGoals";
import { fetchResearchProgressGoal, saveResearchProgressGoal } from "../lib/research-progress-goal-sync-client";
import type { GoalProgress } from "../lib/research-progress";

/** One contributor's sync state, replaced when the contributor changes so a late answer can't touch the next one. */
interface SyncSession {
  contributorId: string;
  /** The account load. Changes are sent only once it is `"open"`; `"signedOut"` means it answered `401`. */
  phase: "loading" | "open" | "failed" | "signedOut";
  /** The page was left or the contributor changed, so a late load answer is ignored. */
  closed: boolean;
  /** Token of the latest change the account hasn't confirmed. */
  pending: string | undefined;
  /** Whether a send loop is already running. */
  sending: boolean;
}

/** `"failed"`: a change hasn't reached the account. `"retrying"`: it is being tried again. `"ok"`: nothing to report. */
export type ResearchGoalAccountSave = "ok" | "failed" | "retrying";

/** The state while another attempt runs: a first attempt isn't reported, only one after a failure. */
const retryingIfFailed = (state: ResearchGoalAccountSave): ResearchGoalAccountSave =>
  state === "failed" ? "retrying" : state;

export type UseResearchProgressGoalSyncResult = {
  goalProgress: GoalProgress | undefined;
  loaded: boolean;
  /** Set only when the most recent `saveGoal` call failed validation. */
  error: string | null;
  /** Sets (or replaces) `contributorId`'s goal, syncing it to the account when signed in. Returns `false` (and sets `error`) on an invalid target. */
  saveGoal: (targetCompletedTaskCount: number, topic?: string, targetDate?: string) => boolean;
  /** Clears `contributorId`'s goal locally and, when signed in, on the account too. */
  clearGoal: () => void;
  /** Re-derives `goalProgress` against the latest persisted research-progress board, e.g. after a completed task changes the roster. */
  refresh: () => void;
  /** Whether the latest change is known not to have reached the account. */
  accountSave: ResearchGoalAccountSave;
  /** Tries to send an unconfirmed change to the account again. */
  retryAccountSave: () => void;
};

/**
 * Binds `contributorId`'s personal research-progress goal: local-first
 * state (`state/researchProgressGoals.ts`), synced to the account when
 * signed in. Returns an all-`undefined`/no-op result when `contributorId`
 * is unset, matching `ResearchProgressPanel`'s "goal section only for a
 * signed-in visitor" behavior.
 */
export function useResearchProgressGoalSync(contributorId: string | undefined): UseResearchProgressGoalSyncResult {
  const [goalProgress, setGoalProgress] = useState<GoalProgress | undefined>(undefined);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accountSave, setAccountSave] = useState<ResearchGoalAccountSave>("ok");
  const sessionRef = useRef<SyncSession | null>(null);

  /** Sends the local goal (or the clear) until the account has the latest change or a save fails. */
  const sendPending = useCallback(async (session: SyncSession) => {
    if (session.sending) return;
    session.sending = true;
    setAccountSave(retryingIfFailed);
    try {
      // The account route goes by the session cookie, so stop once another contributor takes over.
      while (session.pending !== undefined && sessionRef.current === session) {
        const token = session.pending;
        const local = getGoalForContributor(session.contributorId);
        await saveResearchProgressGoal(
          local
            ? { targetCompletedTaskCount: local.targetCompletedTaskCount, topic: local.topic, targetDate: local.targetDate }
            : null,
        );
        clearPendingResearchGoalChange(session.contributorId, token);
        if (session.pending === token) session.pending = undefined;
      }
      if (sessionRef.current === session) setAccountSave("ok");
    } catch {
      // The local change stands and stays pending until a retry, the next edit or the next page load sends it.
      if (sessionRef.current === session) setAccountSave("failed");
    } finally {
      session.sending = false;
    }
  }, []);

  const refresh = useCallback(() => {
    setGoalProgress(contributorId ? getPersistedGoalProgressForContributor(contributorId) : undefined);
  }, [contributorId]);

  /** Loads the account's goal, then sends a pending change or, without one, adopts the account's goal. */
  const load = useCallback(
    async (session: SyncSession) => {
      session.phase = "loading";
      setAccountSave(retryingIfFailed);
      try {
        const remote = await fetchResearchProgressGoal();
        if (session.closed) return;
        if (remote === null) {
          session.phase = "signedOut";
          // Signed out from the start is local-only, with nothing to report. A login that ended
          // after a failed attempt still leaves that change unsent.
          setAccountSave((state) => (state === "retrying" ? "failed" : state));
          return;
        }
        session.phase = "open";
        // Read again: another tab may have changed the goal during the load.
        session.pending = getPendingResearchGoalChange(session.contributorId) ?? session.pending;
        if (session.pending !== undefined) {
          void sendPending(session);
          return;
        }
        setAccountSave("ok");
        if (remote.goal) {
          setGoalForContributor({ contributorId: session.contributorId, ...remote.goal });
          refresh();
        }
      } catch {
        // Signed in but the load failed (network/server error): keep whatever's already local.
        if (session.closed) return;
        session.phase = "failed";
        setAccountSave(session.pending === undefined ? "ok" : "failed");
      }
    },
    [refresh, sendPending],
  );

  const recordChange = useCallback(
    (session: SyncSession) => {
      session.pending = markPendingResearchGoalChange(session.contributorId);
      if (session.phase === "open") void sendPending(session);
      else if (session.phase === "failed") void load(session);
    },
    [load, sendPending],
  );

  const retryAccountSave = useCallback(() => {
    const session = sessionRef.current;
    if (!session || session.phase === "loading") return;
    if (session.phase === "open") void sendPending(session);
    else void load(session);
  }, [load, sendPending]);

  useEffect(() => {
    sessionRef.current = null;
    refresh();
    setLoaded(true);
    setAccountSave("ok");
    if (!contributorId) return;

    const session: SyncSession = {
      contributorId,
      phase: "loading",
      closed: false,
      pending: getPendingResearchGoalChange(contributorId),
      sending: false,
    };
    sessionRef.current = session;
    void load(session);

    const handleOnline = () => {
      if (session.phase === "failed" || (session.phase === "open" && session.pending !== undefined)) retryAccountSave();
    };
    window.addEventListener("online", handleOnline);
    return () => {
      session.closed = true;
      window.removeEventListener("online", handleOnline);
    };
  }, [contributorId, load, refresh, retryAccountSave]);

  const saveGoal = useCallback(
    (targetCompletedTaskCount: number, topic?: string, targetDate?: string) => {
      if (!contributorId) return false;
      setError(null);
      try {
        setGoalForContributor({ contributorId, targetCompletedTaskCount, topic, targetDate });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save goal.");
        return false;
      }
      refresh();
      if (sessionRef.current) recordChange(sessionRef.current);
      return true;
    },
    [contributorId, refresh, recordChange],
  );

  const clearGoal = useCallback(() => {
    if (!contributorId) return;
    clearGoalForContributor(contributorId);
    refresh();
    if (sessionRef.current) recordChange(sessionRef.current);
  }, [contributorId, refresh, recordChange]);

  return { goalProgress, loaded, error, saveGoal, clearGoal, refresh, accountSave, retryAccountSave };
}
