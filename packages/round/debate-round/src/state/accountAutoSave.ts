/**
 * @fileoverview Debounced auto-save of account items (flows, rounds) — the
 * rules `createFlowAutoSaver` and `createRoundAutoSaver` share. What differs
 * per kind (routes, saved-to-account status, which items qualify) comes in as
 * an {@link AccountAutoSaveAdapter}.
 *
 * Each save sends the last confirmed `updatedAt` as `baseUpdatedAt` and never
 * forces, so a copy saved from another device is reported as a conflict and
 * left alone for the user to resolve in Flow History. A conflicting item, or
 * one the server refused (signed out, too large, invalid), is tried again only
 * after its content, or the account version it is based on, changes.
 *
 * An item the account held before is saved with `requireExisting`, so one
 * removed on another device isn't put back by an edit here. The server answers
 * 410 and the item is marked removed until the user saves it again.
 *
 * A save that failed for a passing reason (no connection, 408, 429, 5xx) is
 * retried by itself with a growing delay, and at once through `retry()` when
 * the browser comes back online, so the last edit before a dropped connection
 * still reaches the account.
 *
 * Such a save may have landed with only its answer lost. The next attempt then
 * conflicts with this browser's own copy, so on a conflict the saver reads the
 * account's copy and, when it is exactly what an unanswered attempt sent,
 * adopts it as the base version instead of reporting a conflict.
 *
 * @module state/accountAutoSave
 */

import type { FlowAccountStatus } from "./flowAccountStatus";
import type { FlowAutoSaveMode } from "./flowAutoSaveSettings";

export const AUTO_SAVE_DELAY_MS = 5000;
/** Wait before the first retry of a failed save; doubles after each failed retry. */
export const AUTO_SAVE_RETRY_MS = 15_000;
/** Longest wait between retries. */
export const AUTO_SAVE_MAX_RETRY_MS = 5 * 60_000;

/** Result of one save: the account's new version, or the version it refused to overwrite. */
export type AccountSaveResult =
  | { conflict: false; summary: { updatedAt: string } }
  | { conflict: true; current: { updatedAt: string } };

export interface AccountSaveOptions {
  baseUpdatedAt: string | null;
  /** Refuse (410) rather than create the row when the account no longer has the item. */
  requireExisting: boolean;
}

/** What the saver needs to know about one kind of account item. */
export interface AccountAutoSaveAdapter<T extends { id: number }> {
  save: (item: T, opts: AccountSaveOptions) => Promise<AccountSaveResult>;
  /** Reads the account's copy of an item; `null` when there is none. */
  fetchSaved: (id: number) => Promise<T | null>;
  /** Whether an item with this status should be saved in this mode. Never asked in mode `"off"`. */
  shouldSave: (item: T, status: FlowAccountStatus, mode: FlowAutoSaveMode) => boolean;
  hash: (item: T) => string;
  getStatus: (item: T) => FlowAccountStatus;
  getUpdatedAt: (item: T) => string | null;
  recordSaved: (item: T, updatedAt: string) => void;
  /** Notes that the account no longer has this item. Its status must stop asking for a save. */
  recordRemoved: (item: T) => void;
  /** Read at each run, so a preference change applies without remounting. */
  getMode: () => FlowAutoSaveMode;
  delayMs?: number;
}

export interface AccountAutoSaver<T> {
  /** Notes the latest items and (re)starts the debounce timer. */
  schedule: (items: readonly T[]) => void;
  /** Saves immediately, failed items included; resolves to the ids saved. Never rejects. */
  flush: () => Promise<number[]>;
  /** Tries again now if a save is waiting to be retried; otherwise does nothing. */
  retry: () => void;
  /** Cancels any pending save or retry, for good. A run already started finishes but is not retried. */
  dispose: () => void;
}

/** The HTTP status a failed save was answered with; `null` when there was no answer. */
function failureStatus(error: unknown): number | null {
  const status = error instanceof Error ? (error as Error & { status?: unknown }).status : undefined;
  return typeof status === "number" ? status : null;
}

/** Whether a failed save is worth repeating unchanged: no answer at all, or a passing server state. */
export function isTransientFailure(error: unknown): boolean {
  const status = failureStatus(error);
  if (status === null) return true;
  return status === 408 || status === 429 || status >= 500;
}

export function createAccountAutoSaver<T extends { id: number }>(adapter: AccountAutoSaveAdapter<T>): AccountAutoSaver<T> {
  const { save, fetchSaved, shouldSave, hash: hashOf, getStatus, getUpdatedAt, recordSaved, recordRemoved, getMode } = adapter;
  const delayMs = adapter.delayMs ?? AUTO_SAVE_DELAY_MS;
  let latest: readonly T[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryDelayMs = AUTO_SAVE_RETRY_MS;
  let running: Promise<number[]> | null = null;
  let disposed = false;
  /** The last attempt that was refused or conflicted (its content hash and base version), by item id. */
  const blocked = new Map<number, string>();
  /** Content hash of the last attempt that failed for a passing reason, by item id. */
  let failed = new Map<number, string>();
  /** Content hashes of attempts that never got a clear answer, so may have landed, by item id. */
  const unanswered = new Map<number, Set<string>>();

  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  const clearRetryTimer = () => {
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
  };

  /** Saves one item, first adopting the account's copy as the base if it is our own unanswered save. */
  const saveOne = async (item: T): Promise<"saved" | "conflict"> => {
    const result = await save(item, {
      baseUpdatedAt: getUpdatedAt(item),
      requireExisting: getStatus(item) === "unsaved",
    });
    if (!result.conflict) {
      recordSaved(item, result.summary.updatedAt);
      return "saved";
    }
    const sent = unanswered.get(item.id);
    if (!sent) return "conflict";
    const accountCopy = await fetchSaved(item.id);
    if (!accountCopy || !sent.has(hashOf(accountCopy))) return "conflict";
    recordSaved(accountCopy, result.current.updatedAt);
    if (getStatus(item) === "saved") return "saved";
    const again = await save(item, { baseUpdatedAt: result.current.updatedAt, requireExisting: true });
    if (again.conflict) return "conflict";
    recordSaved(item, again.summary.updatedAt);
    return "saved";
  };

  const run = async (retryFailed: boolean): Promise<number[]> => {
    const saved: number[] = [];
    // Rebuilt each run, so an item since saved, archived or closed stops being retried.
    const stillFailed = new Map<number, string>();
    const mode = getMode();
    if (mode !== "off") {
      for (const item of latest) {
        const status = getStatus(item);
        if (status === "saved" || !shouldSave(item, status, mode)) continue;
        const hash = hashOf(item);
        const attempt = `${getUpdatedAt(item) ?? ""} ${hash}`;
        if (blocked.get(item.id) === attempt) continue;
        if (!retryFailed && failed.get(item.id) === hash) {
          stillFailed.set(item.id, hash);
          continue;
        }
        try {
          if ((await saveOne(item)) === "saved") {
            blocked.delete(item.id);
            saved.push(item.id);
          } else {
            blocked.set(item.id, attempt);
          }
          unanswered.delete(item.id);
        } catch (error) {
          if (failureStatus(error) === 410) {
            recordRemoved(item);
            blocked.delete(item.id);
            unanswered.delete(item.id);
          } else if (isTransientFailure(error)) {
            stillFailed.set(item.id, hash);
            unanswered.set(item.id, (unanswered.get(item.id) ?? new Set()).add(hash));
          } else {
            blocked.set(item.id, attempt);
          }
        }
      }
    }
    failed = stillFailed;
    armRetry();
    return saved;
  };

  const start = (retryFailed: boolean): Promise<number[]> => {
    clearTimer();
    // Serialize: a flush while a run is in flight waits, then re-checks.
    running = (running ?? Promise.resolve([] as number[])).then(() => run(retryFailed));
    const current = running;
    void current.then(() => {
      if (running === current) running = null;
    });
    return current;
  };

  const armRetry = () => {
    if (failed.size === 0) {
      clearRetryTimer();
      retryDelayMs = AUTO_SAVE_RETRY_MS;
      return;
    }
    // A disposed saver holds old content: retrying it later could overwrite a newer save.
    if (disposed || retryTimer !== null) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      retryDelayMs = Math.min(retryDelayMs * 2, AUTO_SAVE_MAX_RETRY_MS);
      void start(true);
    }, retryDelayMs);
  };

  return {
    schedule(items) {
      if (disposed) return;
      latest = items;
      clearTimer();
      timer = setTimeout(() => void start(false), delayMs);
    },
    flush: () => start(true),
    retry() {
      if (disposed || failed.size === 0) return;
      clearRetryTimer();
      retryDelayMs = AUTO_SAVE_RETRY_MS;
      void start(true);
    },
    dispose() {
      disposed = true;
      clearTimer();
      clearRetryTimer();
    },
  };
}
