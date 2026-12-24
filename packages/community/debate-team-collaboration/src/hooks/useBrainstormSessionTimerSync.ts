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

export type UseBrainstormSessionTimerSyncResult = {
  timer: BrainstormSessionTimerState | null;
  /** Re-reads the timer from `localStorage`, e.g. after another tab changes it (`storage` event). */
  reloadFromStorage: () => void;
  start: (now?: number) => void;
  pause: (now?: number) => void;
  reset: () => void;
  setDuration: (durationSeconds: number) => void;
};

/** One account load, from the effect that started it. */
type AccountLoad = {
  /** `"open"` accepts saves; `"signedOut"` means the account answered `401`. */
  phase: "loading" | "open" | "signedOut";
  /** The timer was changed in this tab while `phase` was `"loading"`. */
  changedWhileLoading: boolean;
};

/**
 * Binds the signed-in-or-not Team Brainstorm Assist session timer:
 * local-first state (`state/brainstormSessionTimer.ts`), synced to the
 * account when `signedIn` is true.
 */
export function useBrainstormSessionTimerSync(signedIn: boolean): UseBrainstormSessionTimerSyncResult {
  const [timer, setTimer] = useState<BrainstormSessionTimerState | null>(null);
  // `null` while the caller says nobody is signed in.
  const accountLoadRef = useRef<AccountLoad | null>(null);
  const sendingRef = useRef(false);
  const queuedRef = useRef<BrainstormSessionTimerState | null>(null);

  /** Sends `next` to the account, or queues it behind the save in flight. Only the newest queued timer is kept. */
  const send = useCallback(async (next: BrainstormSessionTimerState) => {
    queuedRef.current = next;
    if (sendingRef.current) return;
    sendingRef.current = true;
    while (queuedRef.current) {
      const timerToSend = queuedRef.current;
      queuedRef.current = null;
      try {
        await saveBrainstormSessionTimer(timerToSend);
      } catch {
        // Best-effort — the local apply already succeeded.
      }
    }
    sendingRef.current = false;
  }, []);

  const pushRemote = useCallback(
    (next: BrainstormSessionTimerState) => {
      const load = accountLoadRef.current;
      if (load?.phase === "loading") load.changedWhileLoading = true;
      else if (load?.phase === "open") void send(next);
    },
    [send],
  );

  useEffect(() => {
    const atMount = loadBrainstormSessionTimer();
    setTimer(atMount);
    if (!signedIn) return;

    const load: AccountLoad = { phase: "loading", changedWhileLoading: false };
    accountLoadRef.current = load;
    let cancelled = false;

    /** Opens the account for saves and sends a change made while it was loading. Returns whether there was one. */
    const open = (): boolean => {
      load.phase = "open";
      if (load.changedWhileLoading) void send(loadBrainstormSessionTimer());
      return load.changedWhileLoading;
    };

    fetchBrainstormSessionTimer()
      .then((remote) => {
        if (remote === null) {
          load.phase = "signedOut";
          return;
        }
        // Runs after an unmount too, so a click made just before leaving the page is still sent.
        if (open() || cancelled || !remote.timer) return;
        // Another tab changed the timer during the load, and sends that change itself.
        const local = loadBrainstormSessionTimer();
        if (JSON.stringify(local) !== JSON.stringify(atMount)) return;
        setTimer(applySyncedSessionTimer(remote.timer));
      })
      .catch(() => {
        // Signed in but the load failed (network/server error) — keep
        // whatever's already local, and still try to send changes.
        open();
      });
    return () => {
      cancelled = true;
      accountLoadRef.current = null;
    };
  }, [signedIn, send]);

  const reloadFromStorage = useCallback(() => {
    setTimer(loadBrainstormSessionTimer());
  }, []);

  const start = useCallback(
    (now?: number) => {
      const next = startSessionTimer(now);
      setTimer(next);
      pushRemote(next);
    },
    [pushRemote],
  );

  const pause = useCallback(
    (now?: number) => {
      const next = pauseSessionTimer(now);
      setTimer(next);
      pushRemote(next);
    },
    [pushRemote],
  );

  const reset = useCallback(() => {
    const next = resetSessionTimer();
    setTimer(next);
    pushRemote(next);
  }, [pushRemote]);

  const setDuration = useCallback(
    (durationSeconds: number) => {
      const next = setSessionTimerDuration(durationSeconds);
      setTimer(next);
      pushRemote(next);
    },
    [pushRemote],
  );

  return { timer, reloadFromStorage, start, pause, reset, setDuration };
}
