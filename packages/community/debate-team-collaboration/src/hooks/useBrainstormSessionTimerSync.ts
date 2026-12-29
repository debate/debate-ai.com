"use client";

/**
 * @fileoverview Account sync for `BrainstormBoardPanel`'s session timer —
 * closes `packages/platform/debate-help-docs/content/docs/features/brainstorm-board.mdx`'s
 * "The session timer is `localStorage`-only, not account-synced" Known gap.
 * Wraps `state/brainstormSessionTimer.ts`'s existing local (per-browser)
 * timer store: local-first (works fully signed out, mirroring every other
 * synced field's hook in this repo), then best-effort merges in the
 * account's synced timer on mount and pushes every start/pause/reset/
 * duration change back to the account via the `/api/settings`
 * `brainstormSessionTimer` field, mirroring
 * `useResearchProgressGoalSync.ts`'s split.
 *
 * The newest click wins over the account's copy: a change made while the
 * account load is in flight is sent once the load answers, instead of being
 * overwritten by the older timer it brings back. A failed load doesn't turn
 * syncing off, since each save replaces the whole timer and needs nothing from
 * the load. Saves go out one at a time, so a quick Start then Pause can't
 * reach the account in the wrong order.
 *
 * A change the account hasn't confirmed is also kept in
 * `state/pendingBrainstormTimerChange.ts`, so one whose save failed is sent
 * again on the next visit instead of being undone by the account's older timer.
 *
 * `accountSave` says when a change hasn't reached the account. It is tried
 * again by `retryAccountSave`, with the next change and when the browser comes
 * back online. A retry reads the account first, so a timer changed on another
 * device since then still wins.
 *
 * Unlike that hook, this one isn't keyed by a contributor id — the account
 * row itself is scoped to the real signed-in user via `/api/settings`'s
 * session check, and a session timer has no per-contributor data to key by
 * — so the caller only needs to say *whether* the visitor is signed in.
 * `BrainstormBoardPanel` already derives that from its own
 * `signedInContributorId` prop (present only for a real signed-in visitor —
 * see `lib/session-identity.ts`), so this hook takes that same value as its
 * enable signal rather than introducing a second one.
 *
 * @module hooks/useBrainstormSessionTimerSync
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  applySyncedSessionTimer,
  loadBrainstormSessionTimer,
  pauseSessionTimer,
  resetSessionTimer,
  setSessionTimerDuration,
  startSessionTimer,
} from "../state/brainstormSessionTimer";
import {
  fetchBrainstormSessionTimer,
  saveBrainstormSessionTimer,
} from "../lib/brainstorm-session-timer-sync-client";
import type { BrainstormSessionTimerState } from "../lib/brainstorm-session-timer";
import {
  claimUnknownPendingTimerChange,
  confirmPendingTimerChange,
  forgetUnknownPendingTimerChange,
  getPendingTimerChange,
  isPendingTimerChangeUnsent,
  notePendingTimerChange,
  rebasePendingTimerChange,
  timerFingerprint,
  UNKNOWN_ACCOUNT,
} from "../state/pendingBrainstormTimerChange";

/** `"failed"`: a change hasn't reached the account. `"retrying"`: it is being tried again. `"ok"`: nothing to report. */
export type BrainstormTimerAccountSave = "ok" | "failed" | "retrying";

/** The state while another attempt runs: a first attempt isn't reported, only one after a failure. */
const retryingIfFailed = (state: BrainstormTimerAccountSave): BrainstormTimerAccountSave =>
  state === "failed" ? "retrying" : state;

export type UseBrainstormSessionTimerSyncResult = {
  timer: BrainstormSessionTimerState | null;
  /** Re-reads the timer from `localStorage`, e.g. after another tab changes it (`storage` event). */
  reloadFromStorage: () => void;
  start: (now?: number) => void;
  pause: (now?: number) => void;
  reset: () => void;
  setDuration: (durationSeconds: number) => void;
  /** Whether the latest change is known not to have reached the account. */
  accountSave: BrainstormTimerAccountSave;
  /** Reads the account again, then sends an unconfirmed change unless another device has changed the timer since. */
  retryAccountSave: () => void;
};

/** One visit's account state, from the effect that started it. Retries reuse it. */
type AccountLoad = {
  /** `"open"` accepts saves; `"signedOut"` means the account answered `401`. */
  phase: "loading" | "open" | "signedOut";
  /** The timer was changed in this tab while `phase` was `"loading"`. */
  changedWhileLoading: boolean;
  /** The last load or save failed, so it is tried again when the browser comes back online. */
  needsRetry: boolean;
  /** The account that answered; unconfirmed changes are filed under it. */
  accountId: string;
  /** Fingerprint of the timer the account was last known to hold; `undefined` until it has been read. */
  held: string | undefined;
};

/** A timer waiting to be saved, and the load whose account it is for. */
type QueuedSave = { timer: BrainstormSessionTimerState; load: AccountLoad };

/**
 * Binds the signed-in-or-not Team Brainstorm Assist session timer:
 * local-first state (`state/brainstormSessionTimer.ts`), synced to the
 * account when `signedIn` is true.
 */
export function useBrainstormSessionTimerSync(signedIn: boolean): UseBrainstormSessionTimerSyncResult {
  const [timer, setTimer] = useState<BrainstormSessionTimerState | null>(null);
  const [accountSave, setAccountSave] = useState<BrainstormTimerAccountSave>("ok");
  // `null` while the caller says nobody is signed in.
  const accountLoadRef = useRef<AccountLoad | null>(null);
  const sendingRef = useRef(false);
  const queuedRef = useRef<QueuedSave | null>(null);

  /** Updates `accountSave`, unless the page was left or the login changed since `load` started. */
  const report = useCallback(
    (
      load: AccountLoad,
      state: BrainstormTimerAccountSave | ((current: BrainstormTimerAccountSave) => BrainstormTimerAccountSave),
    ) => {
      if (accountLoadRef.current === load) setAccountSave(state);
    },
    [],
  );

  /** Sends `next` to the account, or queues it behind the save in flight. Only the newest queued timer is kept. */
  const send = useCallback(async (next: QueuedSave) => {
    queuedRef.current = next;
    if (sendingRef.current) return;
    sendingRef.current = true;
    while (queuedRef.current) {
      const { timer: timerToSend, load } = queuedRef.current;
      queuedRef.current = null;
      report(load, retryingIfFailed);
      let saved = false;
      try {
        await saveBrainstormSessionTimer(timerToSend);
        load.held = timerFingerprint(timerToSend);
        confirmPendingTimerChange(load.accountId, timerToSend);
        saved = true;
      } catch {
        // The local apply already succeeded, and the change stays pending for a retry or the next visit.
      }
      // Each save replaces the whole timer, so only the newest one's outcome counts.
      if (!queuedRef.current) {
        load.needsRetry = !saved;
        report(load, saved ? "ok" : "failed");
      }
    }
    sendingRef.current = false;
  }, [report]);

  const pushRemote = useCallback(
    (next: BrainstormSessionTimerState, previous: BrainstormSessionTimerState) => {
      const load = accountLoadRef.current;
      if (!load) return;
      // Signed out before any account was read: there is nobody to keep the change for.
      if (load.phase === "signedOut" && load.accountId === UNKNOWN_ACCOUNT) return;
      notePendingTimerChange(load.accountId, next, previous, load.held);
      if (load.phase === "loading") load.changedWhileLoading = true;
      else if (load.phase === "signedOut") report(load, "failed");
      else void send({ timer: next, load });
    },
    [report, send],
  );

  /**
   * Reads the account, then settles which timer is newer: this browser's
   * unconfirmed change is sent, or the account's timer is adopted. Runs on
   * mount and again for every retry, so a retry can't overwrite a change made
   * on another device since.
   */
  const runLoad = useCallback(
    async (load: AccountLoad) => {
      const atStart = loadBrainstormSessionTimer();
      load.phase = "loading";
      load.changedWhileLoading = false;
      report(load, retryingIfFailed);

      let remote: Awaited<ReturnType<typeof fetchBrainstormSessionTimer>>;
      try {
        remote = await fetchBrainstormSessionTimer();
      } catch {
        // Signed in but the load failed (network/server error): keep
        // whatever's already local, and still try to send changes.
        load.phase = "open";
        load.needsRetry = true;
        if (load.changedWhileLoading) void send({ timer: loadBrainstormSessionTimer(), load });
        else report(load, getPendingTimerChange(load.accountId) ? "failed" : "ok");
        return;
      }
      load.needsRetry = false;
      if (remote === null) {
        load.phase = "signedOut";
        forgetUnknownPendingTimerChange();
        // The login ended after the account was read: its unsent change is still waiting.
        report(load, getPendingTimerChange(load.accountId) ? "failed" : "ok");
        return;
      }
      const held = timerFingerprint(remote.timer);
      load.phase = "open";
      load.accountId = remote.accountId;
      load.held = held;
      claimUnknownPendingTimerChange(remote.accountId);

      const local = loadBrainstormSessionTimer();
      if (load.changedWhileLoading) {
        // Runs after an unmount too, so a click made just before leaving the page is still sent.
        rebasePendingTimerChange(load.accountId, local, held);
        void send({ timer: local, load });
        return;
      }
      // Another tab changed the timer during the load, and sends that change itself.
      if (accountLoadRef.current !== load || JSON.stringify(local) !== JSON.stringify(atStart)) {
        report(load, "ok");
        return;
      }

      const pending = getPendingTimerChange(load.accountId);
      if (pending && isPendingTimerChangeUnsent(pending, held)) {
        // An earlier save never arrived, and nobody has changed the account's timer since.
        setTimer(applySyncedSessionTimer(pending.timer));
        rebasePendingTimerChange(load.accountId, pending.timer, held);
        void send({ timer: pending.timer, load });
        return;
      }
      if (pending) confirmPendingTimerChange(load.accountId, pending.timer);
      if (remote.timer) setTimer(applySyncedSessionTimer(remote.timer));
      report(load, "ok");
    },
    [report, send],
  );

  const retryAccountSave = useCallback(() => {
    const load = accountLoadRef.current;
    // A load or save already under way reports its own outcome.
    if (!load || load.phase === "loading" || sendingRef.current) return;
    void runLoad(load);
  }, [runLoad]);

  useEffect(() => {
    setTimer(loadBrainstormSessionTimer());
    setAccountSave("ok");
    if (!signedIn) return;

    const load: AccountLoad = {
      phase: "loading",
      changedWhileLoading: false,
      needsRetry: false,
      accountId: UNKNOWN_ACCOUNT,
      held: undefined,
    };
    accountLoadRef.current = load;
    void runLoad(load);

    const handleOnline = () => {
      if (load.needsRetry) retryAccountSave();
    };
    window.addEventListener("online", handleOnline);
    return () => {
      accountLoadRef.current = null;
      window.removeEventListener("online", handleOnline);
    };
  }, [signedIn, runLoad, retryAccountSave]);

  const reloadFromStorage = useCallback(() => {
    setTimer(loadBrainstormSessionTimer());
  }, []);

  const start = useCallback(
    (now?: number) => {
      const previous = loadBrainstormSessionTimer();
      const next = startSessionTimer(now);
      setTimer(next);
      pushRemote(next, previous);
    },
    [pushRemote],
  );

  const pause = useCallback(
    (now?: number) => {
      const previous = loadBrainstormSessionTimer();
      const next = pauseSessionTimer(now);
      setTimer(next);
      pushRemote(next, previous);
    },
    [pushRemote],
  );

  const reset = useCallback(() => {
    const previous = loadBrainstormSessionTimer();
    const next = resetSessionTimer();
    setTimer(next);
    pushRemote(next, previous);
  }, [pushRemote]);

  const setDuration = useCallback(
    (durationSeconds: number) => {
      const previous = loadBrainstormSessionTimer();
      const next = setSessionTimerDuration(durationSeconds);
      setTimer(next);
      pushRemote(next, previous);
    },
    [pushRemote],
  );

  return { timer, reloadFromStorage, start, pause, reset, setDuration, accountSave, retryAccountSave };
}
