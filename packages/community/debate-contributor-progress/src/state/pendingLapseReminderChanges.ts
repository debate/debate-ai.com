/**
 * @fileoverview Reminder opt-ins and opt-outs made on this device that the
 * account hasn't confirmed yet, one per contributor.
 *
 * Without it an opt-out whose save failed would undo itself: the next page
 * load reads the account's older "on" and `mergeRemoteStreakLapseReminderEnabled`
 * turns the reminder back on. Device-local bookkeeping, never synced itself.
 * Corrupt or missing JSON reads as "nothing pending", and a refused write is
 * ignored: `useQuestStreakSync` also holds the change in memory for the page.
 *
 * @module state/pendingLapseReminderChanges
 */

const STORAGE_KEY = "streakLapseReminders:pendingAccountChanges";

function readAll(): Map<string, boolean> {
  if (typeof localStorage === "undefined") return new Map();
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return new Map();
    return new Map(
      Object.entries(parsed).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"),
    );
  } catch {
    return new Map();
  }
}

function writeAll(pending: Map<string, boolean>): void {
  if (typeof localStorage === "undefined") return;
  try {
    if (pending.size === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(pending)));
  } catch {
    // Storage full or blocked: the change is still sent from memory while the page is open.
  }
}

/** The contributor's unconfirmed reminder choice, or `undefined` when the account is up to date. */
export function getPendingLapseReminderChange(contributorId: string): boolean | undefined {
  return readAll().get(contributorId);
}

/** Records the contributor's latest reminder choice until the account confirms it. */
export function setPendingLapseReminderChange(contributorId: string, enabled: boolean): void {
  writeAll(readAll().set(contributorId, enabled));
}

/** Forgets a confirmed choice, unless another tab has recorded a different one since. */
export function clearPendingLapseReminderChange(contributorId: string, confirmed: boolean): void {
  const pending = readAll();
  if (pending.get(contributorId) !== confirmed) return;
  pending.delete(contributorId);
  writeAll(pending);
}
