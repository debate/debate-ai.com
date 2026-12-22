"use client";

/**
 * @fileoverview Account sync for a signed-in visitor's own quest-streak
 * preferences — the "account-syncing reminder opt-ins/streak freezes across
 * devices" follow-up named under the "🎮 Gamified Quests" bullet in
 * TODO.md, plus that same follow-up's own gap: the mission-result history
 * `freezeDayKeys` is itself derived from never synced either. Wraps
 * `state/streakLapseReminders.ts`/`state/streakFreezes.ts`/`state/dailyMissionResults.ts`'s
 * existing local (per-contributor-id, localStorage) stores: local-first
 * (works fully signed out, mirroring every other synced field's hook in
 * this repo), then best-effort merges in the account's synced copy on mount
 * (via `mergeRemoteStreakFreezeDayKeys`/`mergeRemoteStreakLapseReminderEnabled`/
 * `mergeRemoteMissionResultDays`'s additive-only merge) and pushes each
 * local change back to the account one op at a time via the `/api/settings`
 * `recordStreakFreezeDayKey`/`setLapseReminderEnabled`/
 * `recordMissionResultDay` ops, mirroring `useResearchProgressGoalSync.ts`'s
 * split.
 *
 * Unlike that hook, there is no single "current value" to hold in state
 * here — `QuestStreaksPanel` already reads both preferences straight from
 * the local stores for every row in its roster (including the signed-in
 * visitor's own), so this hook's job is purely to keep that local copy in
 * sync with the account, not to hold its own copy of the data.
 *
 * `pushFreezeDayKey`/`pushLapseReminderEnabled` each push a single op,
 * resolved server-side against the account's current stored value — not a
 * whole-`questStreakSync`-value replace, which let two tabs/devices
 * silently drop each other's freeze or revert one via a reminder toggle
 * (see `quest-streak-sync.ts#applyQuestStreakFreezeOp`'s docstring).
 *
 * A change the account didn't get is caught up rather than dropped:
 * - Freezes are add-only, so each load sends the local ones the account lacks.
 * - The latest unconfirmed reminder choice is kept in
 *   `state/pendingLapseReminderChanges.ts`, wins over the loaded value, and is
 *   sent again on the next load.
 * - Mission results recorded before the load answers are sent once it has.
 *   Later failures aren't retried here: `dailyMissionResults` is also a
 *   `TOOL_RECORD_COLLECTIONS` store, which carries the full history.
 *
 * Ops go out one at a time. The route reads the `quest_streak_sync` value,
 * applies the op and writes it back, so two in flight could drop one.
 *
 * @module hooks/useQuestStreakSync
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { DailyMissionResult } from "../lib/gamified-quests";
import {
  fetchQuestStreakSync,
  saveLapseReminderEnabledOp,
  saveMissionResultDayOp,
  saveStreakFreezeDayKeyOp,
} from "../lib/quest-streak-sync-client";
import { mergeRemoteMissionResultDays } from "../state/dailyMissionResults";
import {
  clearPendingLapseReminderChange,
  getPendingLapseReminderChange,
  setPendingLapseReminderChange,
} from "../state/pendingLapseReminderChanges";
import { listStreakFreezeDayKeysForContributor, mergeRemoteStreakFreezeDayKeys } from "../state/streakFreezes";
import { mergeRemoteStreakLapseReminderEnabled } from "../state/streakLapseReminders";

/** One contributor's sync state, replaced when the contributor changes so a late answer can't touch the next one. */
interface SyncSession {
  contributorId: string;
  /** Whether the account load succeeded, so ops can be sent. */
  available: boolean;
  /** The latest reminder choice the account hasn't confirmed. */
  reminder: boolean | undefined;
  /** Mission results recorded before the load answered, by `dayKey`. */
  earlyMissionResults: Map<string, DailyMissionResult>;
  /** Tail of the one-at-a-time op queue; never rejects. */
  queue: Promise<void>;
}

export interface UseQuestStreakSyncResult {
  /** Whether the initial mount-time merge attempt (success, failure, or signed-out no-op) has finished. */
  loaded: boolean;
  /**
   * Pushes a single just-spent freeze `dayKey` to the account, resolved
   * server-side against the account's current stored freeze list. Call this
   * right after `state/streakFreezes.ts#applyPersistedStreakFreeze` succeeds
   * for this same contributor: a freeze spent before the account load answers,
   * or whose push fails, is read back from that store by the next load.
   */
  pushFreezeDayKey: (dayKey: string) => void;
  /**
   * Pushes the contributor's current reminder opt-in to the account,
   * resolved server-side without disturbing the account's stored freeze
   * list. Remembered until the account confirms it. Call this right after
   * `state/streakLapseReminders.ts#setStreakLapseReminderEnabled` for this
   * same contributor.
   */
  pushLapseReminderEnabled: (enabled: boolean) => void;
  /**
   * Pushes a single just-recorded mission-result day to the account,
   * resolved server-side against the account's current stored
   * `missionResultDays` and upserted by `dayKey`. Best-effort; held until the
   * account load answers. Call this right after
   * `state/dailyMissionResults.ts#computeAndSavePersistedDailyMissionResult`
   * succeeds for this same contributor.
   */
  pushMissionResultDay: (entry: DailyMissionResult) => void;
}

/**
 * Binds `contributorId`'s personal quest-streak preferences: local-first
 * state, synced to the account when signed in. Returns a no-op result when
 * `contributorId` is unset, matching `QuestStreaksPanel`'s "sync only the
 * signed-in visitor's own row" behavior.
 *
 * `onMerged` fires once, at most, if the mount-time account fetch actually
 * changed something locally (e.g. a freeze applied on another device) —
 * callers use it to re-render whatever's already reading the local store.
 */
export function useQuestStreakSync(contributorId: string | undefined, onMerged?: () => void): UseQuestStreakSyncResult {
  const [loaded, setLoaded] = useState(false);
  const sessionRef = useRef<SyncSession | null>(null);
  const onMergedRef = useRef(onMerged);
  onMergedRef.current = onMerged;

  const enqueue = useCallback((session: SyncSession, op: () => Promise<void>) => {
    session.queue = session.queue
      .then(() => (sessionRef.current === session ? op() : undefined))
      .catch(() => {
        // Best-effort — the local change already succeeded; see the file
        // overview for how each kind of change is caught up.
      });
  }, []);

  const enqueueReminder = useCallback(
    (session: SyncSession) => {
      enqueue(session, async () => {
        // Read when the op runs, so several quick toggles send only the latest.
        const enabled = session.reminder;
        if (enabled === undefined) return;
        await saveLapseReminderEnabledOp(enabled);
        if (session.reminder !== enabled) return;
        session.reminder = undefined;
        clearPendingLapseReminderChange(session.contributorId, enabled);
      });
    },
    [enqueue],
  );

  useEffect(() => {
    sessionRef.current = null;
    setLoaded(false);
    if (!contributorId) {
      setLoaded(true);
      return;
    }

    const session: SyncSession = {
      contributorId,
      available: false,
      reminder: getPendingLapseReminderChange(contributorId),
      earlyMissionResults: new Map(),
      queue: Promise.resolve(),
    };
    sessionRef.current = session;

    let cancelled = false;
    fetchQuestStreakSync()
      .then((remote) => {
        if (cancelled || remote === null) return;
        session.available = true;

        const synced = remote.questStreakSync;
        const accountFreezes = new Set(synced?.freezeDayKeys ?? []);
        for (const dayKey of listStreakFreezeDayKeysForContributor(contributorId)) {
          if (!accountFreezes.has(dayKey)) enqueue(session, () => saveStreakFreezeDayKeyOp(dayKey));
        }
        if (session.reminder !== undefined) enqueueReminder(session);
        for (const entry of session.earlyMissionResults.values()) {
          enqueue(session, () => saveMissionResultDayOp(entry));
        }
        session.earlyMissionResults.clear();

        if (!synced) return;
        const freezeChanged = mergeRemoteStreakFreezeDayKeys(contributorId, synced.freezeDayKeys);
        const reminderChanged =
          session.reminder === undefined &&
          mergeRemoteStreakLapseReminderEnabled(contributorId, synced.lapseReminderEnabled);
        const missionResultChanged = mergeRemoteMissionResultDays(contributorId, synced.missionResultDays ?? []);
        if (freezeChanged || reminderChanged || missionResultChanged) onMergedRef.current?.();
      })
      .catch(() => {
        // Signed in but the load failed (network/server error) — keep
        // whatever's already local rather than blocking, mirroring
        // useResearchProgressGoalSync's same catch.
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    // The session outlives an unmount on purpose: ops already queued still go out.
    return () => {
      cancelled = true;
    };
  }, [contributorId, enqueue, enqueueReminder]);

  const pushFreezeDayKey = useCallback(
    (dayKey: string) => {
      const session = sessionRef.current;
      if (session?.available) enqueue(session, () => saveStreakFreezeDayKeyOp(dayKey));
    },
    [enqueue],
  );

  const pushLapseReminderEnabled = useCallback(
    (enabled: boolean) => {
      const session = sessionRef.current;
      if (!session) return;
      session.reminder = enabled;
      setPendingLapseReminderChange(session.contributorId, enabled);
      if (session.available) enqueueReminder(session);
    },
    [enqueueReminder],
  );

  const pushMissionResultDay = useCallback(
    (entry: DailyMissionResult) => {
      const session = sessionRef.current;
      if (!session) return;
      if (session.available) enqueue(session, () => saveMissionResultDayOp(entry));
      else session.earlyMissionResults.set(entry.dayKey, entry);
    },
    [enqueue],
  );

  return { loaded, pushFreezeDayKey, pushLapseReminderEnabled, pushMissionResultDay };
}
