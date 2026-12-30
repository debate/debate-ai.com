/**
 * @fileoverview Keeps the qualification cutoff (`qualificationCutoff.ts`) in
 * step with the account's `user_settings.qualification_cutoff`.
 *
 * A cutoff the account hasn't confirmed is kept in `localStorage`. Without that
 * it would undo itself: the next page load takes the account's copy, which is
 * still the older one. Each entry also lists what the account may have held
 * when the change was made (`replaces`). If the account holds something else by
 * the next load, another device has saved since, and that value stands. No
 * clocks are compared.
 *
 * Entries are filed by account, so one person's unsaved cutoff isn't sent to
 * the next person who signs in. One saved while signed out goes to the next
 * account that loads, but only if that account has no cutoff.
 *
 * The same rules as `leaderboard/my-ranked-teams/myRankedTeamsAccount.ts`.
 *
 * @module state/qualificationCutoffAccount
 */

import {
  getPersistedQualificationCutoff,
  parseQualificationCutoff,
  resetPersistedQualificationCutoff,
  savePersistedQualificationCutoff,
  type QualificationCutoffSettings,
} from "./qualificationCutoff";
import { fetchQualificationCutoff, saveQualificationCutoff } from "./qualification-settings-sync-client";

const PENDING_KEY = "qualificationCutoff:pendingAccountChange";

/** Where a change is filed while the account hasn't been read, so its id isn't known. */
const UNKNOWN_ACCOUNT = "";

/** Where a cutoff saved while signed out waits for a sign-in. */
const SIGNED_OUT = "signed-out";

/** A cutoff, or `null` for none. */
type Cutoff = QualificationCutoffSettings | null;

interface PendingCutoff {
  value: Cutoff;
  /** Everything the account may have held before this change. Absent when the account was never read. */
  replaces?: Cutoff[];
}

export interface QualificationCutoffState {
  cutoff: Cutoff;
  account: "loading" | "signed-in" | "signed-out" | "error";
  /** `"failed"`: a change hasn't reached the account. `"retrying"`: it is being sent again. */
  accountSave: "ok" | "failed" | "retrying";
}

export interface QualificationCutoffAccount {
  getState(): QualificationCutoffState;
  /** Calls `listener` after every state change. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
  /** Reads the account, settles this browser's copy against it and sends an unsent change. Never rejects. */
  load(): Promise<void>;
  /** Sets the cutoff, or removes it with `null`, here and then in the account. Never rejects. */
  save(cutoff: Cutoff): Promise<void>;
  /** Tries again if the account couldn't be read or a change hasn't reached it. */
  retry(): Promise<void>;
}

/** The state before anything has been read, also used for server rendering. */
export const INITIAL_QUALIFICATION_CUTOFF_STATE: QualificationCutoffState = {
  cutoff: null,
  account: "loading",
  accountSave: "ok",
};

function isSame(a: Cutoff, b: Cutoff): boolean {
  if (a === null || b === null) return a === b;
  return a.minPoints === b.minPoints && a.maxQualifiers === b.maxQualifiers;
}

/** Reads a stored value back; `undefined` when it isn't a cutoff or `null`. */
function readCutoff(value: unknown): Cutoff | undefined {
  if (value === null) return null;
  return parseQualificationCutoff(JSON.stringify(value) ?? null) ?? undefined;
}

function readStoredPending(): Map<string, PendingCutoff> {
  const all = new Map<string, PendingCutoff>();
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return all;
    for (const [id, stored] of Object.entries(parsed)) {
      const entry = stored as { value?: unknown; replaces?: unknown } | null;
      const value = entry ? readCutoff(entry.value) : undefined;
      if (!entry || value === undefined) continue;
      const replaces = Array.isArray(entry.replaces)
        ? entry.replaces.map(readCutoff).filter((v): v is Cutoff => v !== undefined)
        : undefined;
      all.set(id, replaces ? { value, replaces } : { value });
    }
  } catch {
    // Corrupt JSON or blocked storage: nothing is pending.
  }
  return all;
}

/** Creates the account side of the cutoff, for one page. */
export function createQualificationCutoffAccount(endpoint = "/api/settings"): QualificationCutoffAccount {
  let state = INITIAL_QUALIFICATION_CUTOFF_STATE;
  const listeners = new Set<() => void>();
  /** The account last read, or `null` while none has been (or nobody is signed in). */
  let accountId: string | null = null;
  /** What that account is known to hold. */
  let held: Cutoff = null;
  /** Whether to read the account before sending: at first, when asked to load, and after a failure. */
  let mustRead = true;
  /** Unconfirmed changes, when storage refuses them. */
  let unstored: Map<string, PendingCutoff> | null = null;
  /** The run in progress, and whether another was asked for meanwhile. */
  let running: Promise<void> | null = null;
  let runAgain = false;

  const publish = (patch: Partial<QualificationCutoffState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  const readPending = () => new Map(unstored ?? readStoredPending());
  const updatePending = (change: (all: Map<string, PendingCutoff>) => void) => {
    const all = readPending();
    change(all);
    try {
      if (all.size === 0) localStorage.removeItem(PENDING_KEY);
      else localStorage.setItem(PENDING_KEY, JSON.stringify(Object.fromEntries(all)));
      unstored = null;
    } catch {
      unstored = all;
    }
  };

  const keepHere = (cutoff: Cutoff) => {
    try {
      if (cutoff) savePersistedQualificationCutoff(cutoff);
      else resetPersistedQualificationCutoff();
    } catch {
      // Storage full or blocked: the page still uses it.
    }
    publish({ cutoff });
  };

  /** Records a change about to be sent. An earlier unconfirmed one may have landed or not. */
  const notePending = (value: Cutoff) =>
    updatePending((all) => {
      const id = accountId ?? UNKNOWN_ACCOUNT;
      const earlier = all.get(id);
      const replaces = earlier
        ? earlier.replaces && [...earlier.replaces, earlier.value]
        : accountId === null
          ? undefined
          : [held];
      all.set(id, replaces ? { value, replaces } : { value });
    });

  /** Files a change made with nobody signed in for the next account. Removing the cutoff only takes the last one back. */
  const fileAsSignedOut = (all: Map<string, PendingCutoff>, value: Cutoff) => {
    if (value === null) all.delete(SIGNED_OUT);
    else all.set(SIGNED_OUT, { value, replaces: [null] });
  };

  /** Files changes that belong to no account yet under the one just read. */
  const claimUnfiled = (id: string) =>
    updatePending((all) => {
      const unknown = all.get(UNKNOWN_ACCOUNT);
      if (unknown && id !== UNKNOWN_ACCOUNT) {
        all.delete(UNKNOWN_ACCOUNT);
        all.set(id, unknown);
      }
      const guest = all.get(SIGNED_OUT);
      all.delete(SIGNED_OUT);
      // The account's own unsent change comes before a guest's.
      if (guest && !all.has(id)) all.set(id, guest);
    });

  /** Forgets a change the account has, unless a newer one was made meanwhile. */
  const confirm = (id: string, sent: Cutoff) =>
    updatePending((all) => {
      const entry = all.get(id);
      if (entry && isSame(entry.value, sent)) all.delete(id);
    });

  /** Reads the account and settles this browser's copy. Resolves to whether someone is signed in. */
  const read = async (): Promise<boolean> => {
    const answer = await fetchQualificationCutoff(endpoint);
    if (!answer) {
      accountId = null;
      held = null;
      updatePending((all) => {
        const unknown = all.get(UNKNOWN_ACCOUNT);
        if (!unknown) return;
        all.delete(UNKNOWN_ACCOUNT);
        fileAsSignedOut(all, unknown.value);
      });
      // A sign-in that ended after a failed save still leaves that change unsent.
      publish({ account: "signed-out", accountSave: state.accountSave === "ok" ? "ok" : "failed" });
      return false;
    }
    const id = answer.accountId ?? UNKNOWN_ACCOUNT;
    accountId = id;
    held = answer.qualificationCutoff;
    mustRead = false;
    claimUnfiled(id);

    const pending = readPending().get(id);
    const applies =
      pending && !isSame(pending.value, held) && (pending.replaces?.some((v) => isSame(v, held)) ?? true);
    if (pending && !applies) confirm(id, pending.value);
    keepHere(pending && applies ? pending.value : held);
    publish({ account: "signed-in" });
    return true;
  };

  const settle = async () => {
    if (state.accountSave === "failed") publish({ accountSave: "retrying" });
    try {
      if (mustRead && !(await read())) return;
      const id = accountId ?? UNKNOWN_ACCOUNT;
      // Read again each time: the cutoff may change while one is being sent.
      for (let entry = readPending().get(id); entry; entry = readPending().get(id)) {
        await saveQualificationCutoff(entry.value, endpoint);
        held = entry.value;
        confirm(id, entry.value);
      }
      publish({ accountSave: "ok" });
    } catch {
      // Whose session it is may have changed, so the next attempt reads the account first.
      const readFailed = mustRead;
      mustRead = true;
      publish({
        ...(readFailed && state.account === "loading" ? { account: "error" as const } : {}),
        accountSave: readPending().has(accountId ?? UNKNOWN_ACCOUNT) ? "failed" : "ok",
      });
    }
  };

  /** Runs `settle` one at a time, once more if asked for while it ran. */
  const run = (): Promise<void> => {
    if (running) {
      runAgain = true;
      return running;
    }
    running = (async () => {
      do {
        runAgain = false;
        await settle();
      } while (runAgain);
      running = null;
    })();
    return running;
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    load: () => {
      publish({ cutoff: getPersistedQualificationCutoff() });
      mustRead = true;
      return run();
    },
    save: async (cutoff) => {
      if (state.account === "signed-out") {
        updatePending((all) => fileAsSignedOut(all, cutoff));
        keepHere(cutoff);
        return;
      }
      notePending(cutoff);
      keepHere(cutoff);
      await run();
    },
    retry: async () => {
      if (state.account === "error" || state.accountSave === "failed") await run();
    },
  };
}
