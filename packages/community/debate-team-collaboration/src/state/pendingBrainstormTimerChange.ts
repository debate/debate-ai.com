/**
 * @fileoverview The brainstorm session timer change made in this browser that
 * the account hasn't confirmed, kept in `localStorage` so it outlives the page.
 *
 * Without it a change whose save failed would undo itself: the next page load
 * reads the account's older timer and writes it over the local one.
 *
 * An entry also lists what the account may hold if nobody else has changed the
 * timer since (`bases`). A later visit compares that with what the account
 * holds then: one of them, and the change never arrived; anything else, and
 * another device has chosen since, so that choice stands. No clocks are
 * compared. Entries are filed by account, so one person's unsaved timer isn't
 * sent to the next person who signs in. Device-local bookkeeping, never synced
 * itself.
 *
 * Corrupt or missing JSON reads as "nothing pending", and a refused write is
 * ignored: the change is still sent once from the open page.
 *
 * @module state/pendingBrainstormTimerChange
 */

import type { BrainstormSessionTimerState } from "../lib/brainstorm-session-timer";
import { isValidBrainstormSessionTimerSyncPayload } from "../lib/brainstorm-session-timer-sync";

const STORAGE_KEY = "brainstormSessionTimer:pendingAccountChange";

/** Where a change is filed while the account hasn't been read, so its id isn't known. */
export const UNKNOWN_ACCOUNT = "";

export interface PendingTimerChange {
  timer: BrainstormSessionTimerState;
  /** Fingerprints the account may hold from before the change. Absent when the account was never read. */
  bases?: string[];
}

/** A timer as comparable text, whatever order its fields are in; `""` when the account has none. */
export function timerFingerprint(timer: BrainstormSessionTimerState | null): string {
  if (!timer) return "";
  return JSON.stringify([timer.durationSeconds, timer.status, timer.endsAt, timer.remainingSecondsWhenPaused]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readAll(): Map<string, PendingTimerChange> {
  const pending = new Map<string, PendingTimerChange>();
  if (typeof localStorage === "undefined") return pending;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!isRecord(parsed)) return pending;
    for (const [accountId, entry] of Object.entries(parsed)) {
      // The account would refuse an invalid timer on every visit, so one is never kept.
      if (!isRecord(entry) || !isValidBrainstormSessionTimerSyncPayload(entry.timer)) continue;
      const bases = Array.isArray(entry.bases)
        ? entry.bases.filter((base): base is string => typeof base === "string")
        : undefined;
      pending.set(accountId, bases ? { timer: entry.timer, bases } : { timer: entry.timer });
    }
  } catch {
    // Corrupt JSON or blocked storage: nothing is pending.
  }
  return pending;
}

function writeAll(pending: Map<string, PendingTimerChange>): void {
  if (typeof localStorage === "undefined") return;
  try {
    if (pending.size === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(pending)));
  } catch {
    // Storage full or blocked: the change is still sent once from the open page.
  }
}

/** The account's unconfirmed change, or `undefined` when it is up to date. */
export function getPendingTimerChange(accountId: string): PendingTimerChange | undefined {
  return readAll().get(accountId);
}

/**
 * Records a change about to be sent. `previous` is the timer it was made to,
 * and `held` what the account was last known to hold (`undefined` if never
 * read). An earlier unconfirmed change may have landed or not, so the account
 * may hold it or anything it could have replaced.
 */
export function notePendingTimerChange(
  accountId: string,
  timer: BrainstormSessionTimerState,
  previous: BrainstormSessionTimerState,
  held: string | undefined,
): void {
  const pending = readAll();
  const earlier = pending.get(accountId);
  const before = earlier ? earlier.bases && [...earlier.bases, timerFingerprint(earlier.timer)] : [];
  const bases =
    held === undefined || before === undefined
      ? undefined
      : [...new Set([...before, held, timerFingerprint(previous)])];
  writeAll(pending.set(accountId, bases ? { timer, bases } : { timer }));
}

/** Records a change that is about to be sent to an account just read, and known to hold `held`. */
export function rebasePendingTimerChange(accountId: string, timer: BrainstormSessionTimerState, held: string): void {
  writeAll(readAll().set(accountId, { timer, bases: [held] }));
}

/** Forgets a change the account confirmed, unless a newer one has been recorded since. */
export function confirmPendingTimerChange(accountId: string, timer: BrainstormSessionTimerState): void {
  const pending = readAll();
  const entry = pending.get(accountId);
  if (!entry || timerFingerprint(entry.timer) !== timerFingerprint(timer)) return;
  pending.delete(accountId);
  writeAll(pending);
}

/** Files a change made before the account was known under it. It is newer than one already there. */
export function claimUnknownPendingTimerChange(accountId: string): void {
  if (accountId === UNKNOWN_ACCOUNT) return;
  const pending = readAll();
  const unknown = pending.get(UNKNOWN_ACCOUNT);
  if (!unknown) return;
  pending.delete(UNKNOWN_ACCOUNT);
  writeAll(pending.set(accountId, unknown));
}

/** Drops a change filed under no account: the browser turned out to be signed out. */
export function forgetUnknownPendingTimerChange(): void {
  const pending = readAll();
  if (pending.delete(UNKNOWN_ACCOUNT)) writeAll(pending);
}

/** Whether a pending change never reached an account that now holds `held`, and still applies. */
export function isPendingTimerChangeUnsent({ timer, bases }: PendingTimerChange, held: string): boolean {
  if (held === timerFingerprint(timer)) return false;
  return bases === undefined || held === "" || bases.includes(held);
}
