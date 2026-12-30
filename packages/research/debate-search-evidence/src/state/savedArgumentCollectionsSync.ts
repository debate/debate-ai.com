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
 * `status()` is what the page tells the user: which changes the account
 * refused, and whether any are still waiting after a failed save. A refused
 * change is already in this browser's list, so the account's list is read
 * again and put back.
 *
 * @module state/savedArgumentCollectionsSync
 */

import type { AccountArgumentCollections } from "../lib/argument-library-collections-client";
import {
  applySavedArgumentCollectionOp,
  isValidSavedArgumentCollectionsList,
  normalizeSavedArgumentCollectionName,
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

/** A change the account turned down for good. */
export type SavedArgumentCollectionRefusal = {
  op: SavedArgumentCollectionOp;
  /** The account's own explanation, or "" if it gave none. */
  reason: string;
};

/**
 * Whether changes are waiting after a save that didn't get through.
 * - `failed`: they will be sent again.
 * - `login-ended`: the same, but the account wants a new sign-in first.
 * - `retrying`: the user asked for another try, and it is running.
 */
export type SavedArgumentCollectionsUnsent = "none" | "failed" | "login-ended" | "retrying";

export type SavedArgumentCollectionsStatus = {
  /** Refused changes nobody has dismissed yet. */
  refusals: SavedArgumentCollectionRefusal[];
  unsent: SavedArgumentCollectionsUnsent;
};

export const INITIAL_SAVED_COLLECTIONS_STATUS: SavedArgumentCollectionsStatus = { refusals: [], unsent: "none" };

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
  /** The same object until something in it changes; the list's change event says when. */
  status: () => SavedArgumentCollectionsStatus;
  /** Reads the account again, then sends what is waiting. Never rejects. */
  retry: () => Promise<void>;
  dismissRefusals: () => void;
};

function statusOf(error: unknown): unknown {
  return typeof error === "object" && error !== null ? (error as { status?: unknown }).status : undefined;
}

/** The collections an op is about, normalized. A rename is about two. */
function namesIn(op: SavedArgumentCollectionOp): string[] {
  return [
    op.addSavedArgumentCollection?.name,
    op.removeSavedArgumentCollection,
    op.renameSavedArgumentCollection?.oldName,
    op.renameSavedArgumentCollection?.newName,
    op.updateSavedArgumentCollectionTags?.name,
  ]
    .filter((name) => name !== undefined)
    .map(normalizeSavedArgumentCollectionName);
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
  /** Held while ops are sent or the account is re-read, so a list read before a send can't replace one made after it. */
  let busy = false;
  let status = INITIAL_SAVED_COLLECTIONS_STATUS;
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

  function setStatus(change: Partial<SavedArgumentCollectionsStatus>): void {
    const next = { ...status, ...change };
    if (next.refusals === status.refusals && next.unsent === status.unsent) return;
    status = next;
    window.dispatchEvent(new Event(SAVED_COLLECTIONS_CHANGE_EVENT));
  }

  /**
   * Sends the account's logged ops one at a time, oldest first, and stops at
   * the first that doesn't get through: a later op may depend on it. The log is
   * re-read each time, so an op added meanwhile goes too, and one another tab
   * has already sent doesn't.
   */
  async function sendLogged(account: string): Promise<{ delivered: boolean; refused: boolean }> {
    let refused = false;
    for (let next = pendingFor(account)[0]; next; next = pendingFor(account)[0]) {
      const { id, op } = next;
      try {
        await sendOp(op);
      } catch (error) {
        if (statusOf(error) !== 400) {
          setStatus({ unsent: statusOf(error) === 401 ? "login-ended" : "failed" });
          return { delivered: false, refused };
        }
        refused = true;
        setStatus({ refusals: [...status.refusals, { op, reason: error instanceof Error ? error.message : "" }] });
      }
      settled.add(id);
      updatePending((log) => {
        log.set(
          account,
          (log.get(account) ?? []).filter((pending) => pending.id !== id),
        );
      });
    }
    setStatus({ unsent: "none" });
    return { delivered: true, refused };
  }

  async function sendPending(): Promise<void> {
    if (accountId === null || busy) return;
    busy = true;
    try {
      let again = true;
      while (again) {
        const { delivered, refused } = await sendLogged(accountId);
        if (refused) {
          // The refused change is still in this browser's list. If the account
          // can't be read (or the list stored) now, the next page load puts its list back.
          try {
            const account = await fetchAccount();
            if (account && (account.accountId ?? UNKNOWN_ACCOUNT) === accountId) showAccountList(account);
          } catch {
            // The refusal itself is already in `status`.
          }
        }
        // Changes made during that read are waiting.
        again = delivered && refused;
      }
    } finally {
      busy = false;
    }
  }

  /** The account's list, with the changes it hasn't confirmed on top. */
  function showAccountList({ accountId: id = UNKNOWN_ACCOUNT, collections }: AccountArgumentCollections): void {
    write(pendingFor(id).reduce((list, { op }) => applySavedArgumentCollectionOp(list, op).next, collections));
  }

  function openAccount(account: AccountArgumentCollections): void {
    const id = account.accountId ?? UNKNOWN_ACCOUNT;
    if (accountId !== null && id !== accountId) setStatus({ refusals: [] });
    accountId = id;
    if (id !== UNKNOWN_ACCOUNT) {
      updatePending((log) => {
        // Signed-out collections first: a change made before the account answered may be to one of them.
        log.set(id, [id, SIGNED_OUT, UNKNOWN_ACCOUNT].flatMap((filed) => log.get(filed) ?? []));
        log.delete(SIGNED_OUT);
        log.delete(UNKNOWN_ACCOUNT);
      });
    }
    showAccountList(account);
  }

  /**
   * Reads the account before sending: after a new sign-in it may be a different
   * one, which must get its own list and none of the last one's changes.
   */
  async function retry(): Promise<void> {
    if (accountId === null || busy) return;
    busy = true;
    setStatus({ unsent: "retrying" });
    try {
      const account = await fetchAccount();
      if (!account) {
        setStatus({ unsent: "login-ended" });
        return;
      }
      openAccount(account);
    } catch {
      setStatus({ unsent: "failed" });
      return;
    } finally {
      busy = false;
    }
    await sendPending();
  }

  function sync(op: SavedArgumentCollectionOp): void {
    const names = namesIn(op);
    const unrelated = status.refusals.filter((refusal) => !namesIn(refusal.op).some((name) => names.includes(name)));
    if (unrelated.length < status.refusals.length) setStatus({ refusals: unrelated });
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
        openAccount(account);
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

  return {
    read,
    write,
    sync,
    load,
    status: () => status,
    retry,
    dismissRefusals: () => {
      if (status.refusals.length > 0) setStatus({ refusals: [] });
    },
  };
}
