/**
 * @fileoverview The browser side of the saved Argument Library collections
 * (`hooks/useSavedArgumentCollections.ts`): the list in `localStorage`, and
 * the changes to it that the account hasn't confirmed.
 *
 * Each change is sent to `/api/settings` as one op. An op whose save failed,
 * or made before the account answered, would otherwise undo itself: the next
 * page load replaces this browser's list with the account's, which never got
 * it. So ops are logged under `PENDING_KEY` until the account answers for
 * them. A page load replays the log over the account's list, with the reducer
 * the server uses (`applySavedArgumentCollectionOp`), and sends it again;
 * within the page it goes out with the next change or on `online`.
 *
 * `debate-round`'s `state/accountPresetStore.ts` does this for presets, but
 * keeps one change per name. A collection can also be renamed, which touches
 * two names, so the ops are kept whole and in order here instead.
 *
 * The log is filed by account, so one person's unsent changes aren't sent to
 * the next person who signs in on this browser. Collections made while signed
 * out belong to nobody yet, so they wait under {@link SIGNED_OUT} and are added
 * to the account that signs in next.
 *
 * @module state/savedArgumentCollectionsSync
 */

import type { AccountArgumentCollections } from "../lib/argument-library-collections-client";
import {
  applySavedArgumentCollectionOp,
  isValidSavedArgumentCollectionsList,
  normalizeSavedArgumentCollectionOpPatch,
  type SavedArgumentCollection,
  type SavedArgumentCollectionOp,
} from "../lib/argument-library-collections";

export const SAVED_COLLECTIONS_STORAGE_KEY = "saved-argument-collections";
/** Same-tab window event fired when the list changes. */
export const SAVED_COLLECTIONS_CHANGE_EVENT = "saved-argument-collections-changed";
const PENDING_KEY = "saved-argument-collections:pendingAccountChanges";

/** Where an op is filed while the account hasn't been read, so its id isn't known. */
const UNKNOWN_ACCOUNT = "";

/**
 * Where collections made while signed out wait for a sign-in, as one add each.
 * The list a signed-out browser shows can be left over from an earlier account,
 * so changes to any other collection aren't kept: they must not touch the next one's.
 */
const SIGNED_OUT = "signed-out";

type PendingOp = { id: string; op: SavedArgumentCollectionOp };
/** Account id → its unconfirmed ops, oldest first. */
type PendingLog = Map<string, PendingOp[]>;

export type SavedArgumentCollectionsSyncOptions = {
  /** Reads the account's list. `null` means signed out. */
  fetchAccount: () => Promise<AccountArgumentCollections | null>;
  /** Rejects when the save failed; an error with `status` 400 means it was refused for good. */
  sendOp: (op: SavedArgumentCollectionOp) => Promise<void>;
};

export type SavedArgumentCollectionsSync = {
  read: () => SavedArgumentCollection[];
  /** Saves the list here and tells this tab's other readers. */
  write: (list: SavedArgumentCollection[]) => void;
  /** Logs a change already made with `write`, and sends it if the account is known. */
  sync: (op: SavedArgumentCollectionOp) => void;
  /** Reads the account once per page load, however many callers there are. Never rejects. */
  load: () => Promise<void>;
};

function isRefusal(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { status?: unknown }).status === 400;
}

function parsePendingOp(value: unknown): PendingOp | null {
  if (typeof value !== "object" || value === null) return null;
  const { id, op } = value as Record<string, unknown>;
  const { valid } = normalizeSavedArgumentCollectionOpPatch(op);
  return typeof id === "string" && Object.keys(valid).length > 0 ? { id, op: valid } : null;
}

function readPending(): PendingLog {
  const log: PendingLog = new Map();
  if (typeof localStorage === "undefined") return log;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null");
    if (typeof parsed !== "object" || parsed === null) return log;
    for (const [account, stored] of Object.entries(parsed)) {
      if (Array.isArray(stored)) log.set(account, stored.map(parsePendingOp).filter((op) => op !== null));
    }
  } catch {
    // Unreadable: nothing pending.
  }
  return log;
}

/** Re-reads the log, changes it and stores it. Returns `false` when storage is full or blocked. */
function updatePending(update: (log: PendingLog) => void): boolean {
  if (typeof localStorage === "undefined") return false;
  const log = readPending();
  update(log);
  const kept = [...log].filter(([, ops]) => ops.length > 0);
  try {
    if (kept.length === 0) localStorage.removeItem(PENDING_KEY);
    else localStorage.setItem(PENDING_KEY, JSON.stringify(Object.fromEntries(kept)));
    return true;
  } catch {
    return false;
  }
}

function toPendingOp(op: SavedArgumentCollectionOp): PendingOp {
  return { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`, op };
}

/** Folds signed-out changes into the collections waiting under {@link SIGNED_OUT}. */
function addSignedOutOps(log: PendingLog, ops: SavedArgumentCollectionOp[]): void {
  const waiting = (log.get(SIGNED_OUT) ?? []).map(({ op }) => op);
  const made = [...waiting, ...ops].reduce<SavedArgumentCollection[]>(
    (list, op) => applySavedArgumentCollectionOp(list, op).next,
    [],
  );
  log.set(
    SIGNED_OUT,
    made.map((collection) => toPendingOp({ addSavedArgumentCollection: collection })),
  );
}

export function createSavedArgumentCollectionsSync({
  fetchAccount,
  sendOp,
}: SavedArgumentCollectionsSyncOptions): SavedArgumentCollectionsSync {
  let loading: Promise<void> | null = null;
  /** The signed-in account's id, or `null` while it hasn't been read (or there is none). */
  let accountId: string | null = null;
  let signedOut = false;
  let sending = false;
  /** Ops the account has answered for. Storage may refuse to drop them, and they mustn't be sent forever. */
  const settled = new Set<string>();

  const pendingFor = (account: string) => (readPending().get(account) ?? []).filter(({ id }) => !settled.has(id));

  function read(): SavedArgumentCollection[] {
    if (typeof localStorage === "undefined") return [];
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(SAVED_COLLECTIONS_STORAGE_KEY) ?? "null");
      return isValidSavedArgumentCollectionsList(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function write(list: SavedArgumentCollection[]): void {
    if (typeof localStorage !== "undefined") localStorage.setItem(SAVED_COLLECTIONS_STORAGE_KEY, JSON.stringify(list));
    window.dispatchEvent(new Event(SAVED_COLLECTIONS_CHANGE_EVENT));
  }

  /**
   * Sends the account's logged ops one at a time, oldest first, and stops at
   * the first that doesn't get through: a later op may depend on it. The log is
   * re-read each time, so an op added meanwhile goes too, and one another tab
   * has already sent doesn't.
   */
  async function sendPending(): Promise<void> {
    const account = accountId;
    if (account === null || sending) return;
    sending = true;
    try {
      for (let next = pendingFor(account)[0]; next; next = pendingFor(account)[0]) {
        const { id, op } = next;
        try {
          await sendOp(op);
        } catch (error) {
          if (!isRefusal(error)) return;
        }
        settled.add(id);
        updatePending((log) => {
          log.set(
            account,
            (log.get(account) ?? []).filter((pending) => pending.id !== id),
          );
        });
      }
    } finally {
      sending = false;
    }
  }

  function sync(op: SavedArgumentCollectionOp): void {
    if (signedOut) {
      updatePending((log) => addSignedOutOps(log, [op]));
      return;
    }
    const account = accountId ?? UNKNOWN_ACCOUNT;
    const logged = updatePending((log) => {
      log.set(account, [...(log.get(account) ?? []), toPendingOp(op)]);
    });
    if (logged) void sendPending();
    // Nowhere to keep it, so it gets the one try it always had.
    else if (accountId !== null) sendOp(op).catch(() => {});
  }

  function load(): Promise<void> {
    if (loading) return loading;
    window.addEventListener("online", () => void sendPending());
    loading = fetchAccount().then(
      (account) => {
        if (!account) {
          signedOut = true;
          updatePending((log) => {
            const unknown = log.get(UNKNOWN_ACCOUNT) ?? [];
            log.delete(UNKNOWN_ACCOUNT);
            addSignedOutOps(
              log,
              unknown.map(({ op }) => op),
            );
          });
          return;
        }
        const id = account.accountId ?? UNKNOWN_ACCOUNT;
        accountId = id;
        if (id !== UNKNOWN_ACCOUNT) {
          updatePending((log) => {
            // Signed-out collections first: a change made before the account answered may be to one of them.
            log.set(id, [id, SIGNED_OUT, UNKNOWN_ACCOUNT].flatMap((filed) => log.get(filed) ?? []));
            log.delete(SIGNED_OUT);
            log.delete(UNKNOWN_ACCOUNT);
          });
        }
        write(
          pendingFor(id).reduce((list, { op }) => applySavedArgumentCollectionOp(list, op).next, account.collections),
        );
        void sendPending();
      },
      () => {
        // Signed in but the account couldn't be read: keep this browser's
        // list. Resolved, not rejected, so a later mount doesn't retry within
        // the page; the next page load tries again.
      },
    );
    return loading;
  }

  return { read, write, sync, load };
}
