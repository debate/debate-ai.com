/**
 * @fileoverview The browser side of a named-preset list that is also saved to
 * the account: word-limit presets (`hooks/useWordLimitPresets.ts`) and Outline
 * filter presets (`debate-practice-drills`' `useOutlineFilterPresets.ts`).
 *
 * The list lives in `localStorage` and each change is sent to `/api/settings`
 * as a single op. A change the account hasn't confirmed (its save failed, or
 * the account hadn't answered yet) is kept under `pendingKey`. Without that it
 * would undo itself: the next page load replaces this browser's list with the
 * account's, which never got the change. The next load applies it on top of
 * the account's list and sends it again; within the page it goes out with the
 * next change or when the browser is back online.
 *
 * This is what `debate-webview`'s `useFavoriteTools` does for starred tools,
 * with two differences, both because a preset has a value and a star doesn't:
 * the account can refuse a preset for good (name taken, list full), so a `400`
 * drops the change instead of retrying it, puts the account's list back on
 * screen and is listed in `refusals()` for the panel to explain; and a pending change remembers what
 * kind it is, since "add" and "edit" are refused in opposite cases.
 *
 * Pending changes are filed by account, so one person's unsaved presets aren't
 * sent to the next person who signs in.
 *
 * @module state/accountPresetStore
 */

/**
 * - `add`: a new name. Refused if the account already has it.
 * - `edit`: a new value for a preset the account has. Refused if it was
 *   removed there, so an edit never brings back a preset deleted elsewhere.
 * - `replace`: several unsent changes that end in this preset, whatever the
 *   account has under that name.
 */
export type PresetChange<P> =
  | { kind: "add" | "edit" | "replace"; preset: P }
  | { kind: "remove"; name: string };

/** A change the account turned down for good. */
export type PresetRefusal = {
  /** The preset's name, as typed. */
  name: string;
  kind: PresetChange<unknown>["kind"];
  /** The account's own explanation, or "" if it gave none. */
  reason: string;
};

export type AccountPresetStoreOptions<P extends { name: string }, Op> = {
  /** `localStorage` key of the list. */
  storageKey: string;
  /** `localStorage` key of the changes the account hasn't confirmed. */
  pendingKey: string;
  /** Same-tab window event fired when the list changes. */
  changeEvent: string;
  maxPresets: number;
  normalizeName: (name: string) => string;
  isValidList: (value: unknown) => value is P[];
  /** Reads the account's list. `null` means signed out; a missing list keeps this browser's. */
  fetchAccount: () => Promise<{ accountId?: string; presets?: P[] } | null>;
  saveOp: (op: Op) => Promise<unknown>;
  ops: {
    add: (preset: P) => Op;
    /** Left out when the account has no edit op; an edit is then sent as a remove and an add. */
    edit?: (preset: P) => Op;
    remove: (name: string) => Op;
  };
};

export type AccountPresetStore<P> = {
  read: () => P[];
  /** Saves the list here and tells this tab's other readers. */
  write: (list: P[]) => void;
  /** Records a change already made with `write`, and sends it if the account is known. */
  sync: (change: PresetChange<P>) => void;
  /** Reads the account once per page load, however many callers there are. Never rejects. */
  load: () => Promise<void>;
  /** Refused changes nobody has dismissed yet. The same array until that changes. */
  refusals: () => PresetRefusal[];
  dismissRefusals: () => void;
};

/** Where a change is filed while the account hasn't been read, so its id isn't known. */
const UNKNOWN_ACCOUNT = "";

/** Whether a failed save was turned down for good, rather than lost on the way. */
function isRefusal(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { status?: unknown }).status === 400;
}

/** The one change that stands for `earlier` followed by `later`, neither confirmed. */
function combine<P>(earlier: PresetChange<P> | undefined, later: PresetChange<P>): PresetChange<P> {
  if (!earlier || later.kind === "remove") return later;
  if (earlier.kind === "edit" && later.kind === "edit") return later;
  return { kind: "replace", preset: later.preset };
}

function isSame(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function createAccountPresetStore<P extends { name: string }, Op>(
  options: AccountPresetStoreOptions<P, Op>,
): AccountPresetStore<P> {
  const { storageKey, pendingKey, changeEvent, maxPresets, normalizeName, isValidList, saveOp, ops } = options;

  type Change = PresetChange<P>;
  /** Normalized preset name → change. */
  type Changes = Map<string, Change>;

  let loading: Promise<void> | null = null;
  /** The signed-in account's id, or `null` while it hasn't been read (or there is none). */
  let accountId: string | null = null;
  let signedOut = false;
  /** Held in memory too, so a change is still sent when `localStorage` refuses it. */
  const unsent: Changes = new Map();
  let refused: PresetRefusal[] = [];
  /** Tail of the one-at-a-time op queue, so a remove can't overtake the add before it. Never rejects. */
  let queue: Promise<void> = Promise.resolve();

  const nameOf = (change: Change) => (change.kind === "remove" ? change.name : change.preset.name);
  const keyOf = (change: Change) => normalizeName(nameOf(change));

  function read(): P[] {
    if (typeof localStorage === "undefined") return [];
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "null");
      return isValidList(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function write(list: P[]): void {
    if (typeof localStorage !== "undefined") localStorage.setItem(storageKey, JSON.stringify(list));
    window.dispatchEvent(new Event(changeEvent));
  }

  function parseChange(value: unknown): Change | null {
    if (typeof value !== "object" || value === null) return null;
    const { kind, name, preset } = value as Record<string, unknown>;
    if (kind === "remove") return typeof name === "string" && name.trim() ? { kind, name } : null;
    if (kind !== "add" && kind !== "edit" && kind !== "replace") return null;
    const list: unknown = [preset];
    return isValidList(list) ? { kind, preset: list[0] } : null;
  }

  function readPending(): Map<string, Changes> {
    const all = new Map<string, Changes>();
    if (typeof localStorage === "undefined") return all;
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(pendingKey) ?? "null");
      if (typeof parsed !== "object" || parsed === null) return all;
      for (const [account, stored] of Object.entries(parsed)) {
        if (!Array.isArray(stored)) continue;
        const changes = stored.map(parseChange).filter((change) => change !== null);
        all.set(account, new Map(changes.map((change) => [keyOf(change), change])));
      }
    } catch {
      // Unreadable: nothing pending.
    }
    return all;
  }

  function updatePending(update: (all: Map<string, Changes>) => void): void {
    if (typeof localStorage === "undefined") return;
    try {
      const all = readPending();
      update(all);
      const kept = [...all].filter(([, changes]) => changes.size > 0);
      if (kept.length === 0) localStorage.removeItem(pendingKey);
      else {
        localStorage.setItem(
          pendingKey,
          JSON.stringify(Object.fromEntries(kept.map(([account, changes]) => [account, [...changes.values()]]))),
        );
      }
    } catch {
      // Storage full or blocked: the change is still sent from memory while the page is open.
    }
  }

  /** Removes first, so an add isn't refused by a full list the remove makes room in. */
  function inSendOrder(changes: Changes): [string, Change][] {
    return [...changes].sort(([, a], [, b]) => Number(b.kind === "remove") - Number(a.kind === "remove"));
  }

  async function send(change: Change): Promise<void> {
    if (change.kind === "remove") await saveOp(ops.remove(change.name));
    else if (change.kind === "add") await saveOp(ops.add(change.preset));
    else if (change.kind === "edit" && ops.edit) await saveOp(ops.edit(change.preset));
    else {
      await saveOp(ops.remove(change.preset.name));
      await saveOp(ops.add(change.preset));
    }
  }

  /**
   * Puts the account's list back after it refused a change, with the changes
   * still waiting on top. If the account can't be read, the next page load does it.
   */
  async function restoreFromAccount(account: string): Promise<void> {
    const answer = await options.fetchAccount().catch(() => null);
    if (!answer?.presets || (answer.accountId ?? UNKNOWN_ACCOUNT) !== account) return;
    // Another tab's unsent changes are only in storage; this tab's may only be in memory.
    const waiting: Changes = new Map([...(readPending().get(account) ?? []), ...unsent]);
    write(inSendOrder(waiting).reduce((list, [, change]) => applyChange(list, change), answer.presets));
  }

  function setRefused(next: PresetRefusal[]): void {
    refused = next;
    window.dispatchEvent(new Event(changeEvent));
  }

  /** Sends every change the account hasn't confirmed. Does nothing until the account has been read. */
  function sendUnsent(): void {
    const account = accountId;
    if (account === null) return;
    for (const [key] of inSendOrder(unsent)) {
      queue = queue.then(async () => {
        // Read when the op runs, so several quick edits send only the latest.
        const change = unsent.get(key);
        if (!change) return;
        let refusal: PresetRefusal | null = null;
        try {
          await send(change);
        } catch (error) {
          // The change already applied locally. Unless it was refused, it waits for the next try.
          if (!isRefusal(error)) return;
          const reason = error instanceof Error ? error.message : "";
          refusal = { name: nameOf(change), kind: change.kind, reason };
        }
        // A change made to the same preset meanwhile gets its own answer.
        const isLatest = unsent.get(key) === change;
        if (isLatest) unsent.delete(key);
        updatePending((all) => {
          // Another tab, or a change made while this one was sent, may have recorded something newer.
          const changes = all.get(account);
          if (isSame(changes?.get(key), change)) changes?.delete(key);
        });
        if (!refusal || !isLatest) return;
        setRefused([...refused.filter((other) => normalizeName(other.name) !== key), refusal]);
        // Browser storage can refuse the list too; the queue has to go on regardless.
        await restoreFromAccount(account).catch(() => {});
      });
    }
  }

  function sync(change: Change): void {
    if (signedOut) return;
    const key = keyOf(change);
    const combined = combine(unsent.get(key), change);
    if (refused.some((refusal) => normalizeName(refusal.name) === key)) {
      setRefused(refused.filter((refusal) => normalizeName(refusal.name) !== key));
    }
    unsent.set(key, combined);
    updatePending((all) => {
      const account = accountId ?? UNKNOWN_ACCOUNT;
      const changes: Changes = all.get(account) ?? new Map();
      // An earlier page may have left a change this one hasn't loaded yet.
      all.set(account, changes.set(key, accountId === null ? combine(changes.get(key), combined) : combined));
    });
    sendUnsent();
  }

  function applyChange(list: P[], change: Change): P[] {
    const key = keyOf(change);
    const others = list.filter((preset) => normalizeName(preset.name) !== key);
    const exists = others.length < list.length;
    if (change.kind === "remove") return others;
    if (change.kind === "edit" ? !exists : change.kind === "add" && exists) return list;
    if (exists) return list.map((preset) => (normalizeName(preset.name) === key ? change.preset : preset));
    return list.length < maxPresets ? [...list, change.preset] : list;
  }

  function adoptPending(account: string): void {
    updatePending((all) => {
      const unknown = all.get(UNKNOWN_ACCOUNT);
      if (account === UNKNOWN_ACCOUNT || !unknown) return;
      const changes: Changes = all.get(account) ?? new Map();
      for (const [key, change] of unknown) changes.set(key, combine(changes.get(key), change));
      all.set(account, changes);
      all.delete(UNKNOWN_ACCOUNT);
    });
    // What was stored already includes this page's changes, unless storage refused them.
    for (const [key, change] of readPending().get(account) ?? []) unsent.set(key, change);
  }

  function load(): Promise<void> {
    if (loading) return loading;
    window.addEventListener("online", sendUnsent);
    loading = options.fetchAccount().then(
      (account) => {
        if (!account) {
          signedOut = true;
          unsent.clear();
          updatePending((all) => all.delete(UNKNOWN_ACCOUNT));
          return;
        }
        accountId = account.accountId ?? UNKNOWN_ACCOUNT;
        adoptPending(accountId);
        if (account.presets) {
          write(inSendOrder(unsent).reduce((list, [, change]) => applyChange(list, change), account.presets));
        }
        sendUnsent();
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
    refusals: () => refused,
    dismissRefusals: () => {
      if (refused.length > 0) setRefused([]);
    },
  };
}
