/**
 * @fileoverview The account side of the "My Team" profile that the round
 * dialog fills teams in from (`dialogs/CreateRoundDialog/TeamSection.tsx`).
 *
 * The profile lives in `localStorage` (`myTeamProfile.ts`) and is sent to
 * `/api/settings` as a whole. A profile the account hasn't confirmed (its save
 * failed, or the account hadn't answered yet) is kept here. Without that it
 * would undo itself: the account's copy wins the next time the dialog opens,
 * and it still holds the older one.
 *
 * Each entry also records what the account may have held when the change was
 * made (`replaces`). If the account holds something else by the next load,
 * another device has saved a profile since, and that newer one stands. No
 * clocks are compared.
 *
 * Entries are filed by account, so one person's unsaved profile, which has
 * email addresses in it, isn't sent to the next person who signs in. One saved
 * while signed out belongs to nobody yet: it goes to the next account that
 * loads, but only if that account has no profile, because on a shared browser
 * that may be someone else's.
 *
 * @module state/myTeamProfileAccount
 */

import { fetchUserSettings, saveUserSettings } from "../round/user-settings-client";
import { getMyTeamProfile, saveMyTeamProfile, type MyTeamProfile } from "./myTeamProfile";
import { isValidMyTeamProfileSyncPayload } from "./myTeamProfileSync";

const PENDING_MY_TEAM_PROFILE_KEY = "myTeamProfile:pendingAccountChange";

/** Where a change is filed while the account hasn't been read, so its id isn't known. */
const UNKNOWN_ACCOUNT = "";

/** Where a profile saved while signed out waits for a sign-in. */
const SIGNED_OUT = "signed-out";

const EMPTY_PROFILE: MyTeamProfile = { school: "", email1: "", email2: "" };

type PendingProfile = {
  profile: MyTeamProfile;
  /** Every profile the account may have held before this one. Absent when the account was never read. */
  replaces?: (MyTeamProfile | null)[];
};

/**
 * How a save ended: `saved` to the account; `signed-out`, so it waits here for
 * the next account; `unsent`, kept here to try again; or `refused` by the
 * server for good.
 */
export type MyTeamProfileSaveResult = "saved" | "signed-out" | "unsent" | "refused";

/** The signed-in account's id, or `null` while it hasn't been read (or there is none). */
let accountId: string | null = null;
/** What that account is known to hold. */
let held: MyTeamProfile | null = null;
let signedOut = false;
/** Tail of the one-at-a-time request queue, so a load can't bring back what a save just replaced. Never rejects. */
let queue: Promise<unknown> = Promise.resolve();

/** Clears what this page knows about the account, as a reload would. */
export function resetMyTeamProfileAccountForTests(): void {
  accountId = null;
  held = null;
  signedOut = false;
  queue = Promise.resolve();
}

function isSame(a: MyTeamProfile | null, b: MyTeamProfile | null): boolean {
  if (a === null || b === null) return a === b;
  return a.school === b.school && a.email1 === b.email1 && a.email2 === b.email2;
}

function readPending(): Map<string, PendingProfile> {
  const all = new Map<string, PendingProfile>();
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PENDING_MY_TEAM_PROFILE_KEY) ?? "null");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return all;
    for (const [id, stored] of Object.entries(parsed)) {
      const entry = stored as { profile?: unknown; replaces?: unknown } | null;
      if (!entry || !isValidMyTeamProfileSyncPayload(entry.profile)) continue;
      const replaces = Array.isArray(entry.replaces)
        ? entry.replaces.filter((p): p is MyTeamProfile | null => p === null || isValidMyTeamProfileSyncPayload(p))
        : undefined;
      all.set(id, { profile: entry.profile, ...(replaces ? { replaces } : {}) });
    }
  } catch {
    // Unreadable: nothing pending.
  }
  return all;
}

function updatePending(change: (all: Map<string, PendingProfile>) => void): void {
  try {
    const all = readPending();
    change(all);
    if (all.size === 0) localStorage.removeItem(PENDING_MY_TEAM_PROFILE_KEY);
    else localStorage.setItem(PENDING_MY_TEAM_PROFILE_KEY, JSON.stringify(Object.fromEntries(all)));
  } catch {
    // Storage full or blocked: the change is still sent once, just not retried.
  }
}

function notePending(profile: MyTeamProfile): void {
  updatePending((all) => {
    const id = accountId ?? UNKNOWN_ACCOUNT;
    const earlier = all.get(id);
    if (!earlier) {
      all.set(id, { profile, ...(accountId === null ? {} : { replaces: [held] }) });
      return;
    }
    if (isSame(earlier.profile, profile)) return;
    // The earlier save may have landed without its answer arriving.
    all.set(id, { profile, ...(earlier.replaces ? { replaces: [...earlier.replaces, earlier.profile] } : {}) });
  });
}

/** Keeps a profile saved while signed out for the next account; an empty one only takes the last back. */
function noteSignedOut(profile: MyTeamProfile): void {
  updatePending((all) => {
    if (isSame(profile, EMPTY_PROFILE)) all.delete(SIGNED_OUT);
    // `replaces: [null]`: any profile the account already has stands.
    else all.set(SIGNED_OUT, { profile, replaces: [null] });
  });
}

/** Files changes that belong to no account yet under the one that just loaded. */
function claimUnfiled(id: string): void {
  updatePending((all) => {
    const unknown = all.get(UNKNOWN_ACCOUNT);
    if (unknown && id !== UNKNOWN_ACCOUNT) {
      all.set(id, unknown);
      all.delete(UNKNOWN_ACCOUNT);
    }
    const guest = all.get(SIGNED_OUT);
    // The account's own unsent change comes before a guest's.
    if (guest && !all.has(id)) all.set(id, guest);
    all.delete(SIGNED_OUT);
  });
}

function clearPending(id: string, sent: MyTeamProfile): void {
  updatePending((all) => {
    const entry = all.get(id);
    // A newer profile may have been saved while this one was on its way.
    if (entry && isSame(entry.profile, sent)) all.delete(id);
  });
}

function enqueue<T>(request: () => Promise<T>): Promise<T> {
  const result = queue.then(request);
  queue = result.catch(() => {});
  return result;
}

async function send(profile: MyTeamProfile): Promise<MyTeamProfileSaveResult> {
  const id = accountId ?? UNKNOWN_ACCOUNT;
  try {
    await saveUserSettings({ myTeamProfile: profile });
    held = profile;
    clearPending(id, profile);
    return "saved";
  } catch (error) {
    if ((error as { status?: unknown } | null)?.status !== 400) return "unsent";
    clearPending(id, profile);
    return "refused";
  }
}

/** Reads the account and settles this browser's copy against it, sending a change the account never got. */
async function pull(): Promise<void> {
  const remote = await fetchUserSettings();
  signedOut = remote === null;
  if (!remote) {
    accountId = null;
    const unknown = readPending().get(UNKNOWN_ACCOUNT);
    if (unknown) {
      noteSignedOut(unknown.profile);
      updatePending((all) => all.delete(UNKNOWN_ACCOUNT));
    }
    return;
  }
  const id = remote.accountId ?? UNKNOWN_ACCOUNT;
  accountId = id;
  held = remote.myTeamProfile ?? null;
  claimUnfiled(id);

  const pending = readPending().get(id);
  if (pending) {
    const { profile, replaces } = pending;
    const overtaken = held !== null && replaces !== undefined && !replaces.some((p) => isSame(p, held));
    if (!isSame(held, profile) && !overtaken) {
      saveMyTeamProfile(profile);
      await send(profile);
      return;
    }
    clearPending(id, profile);
  }
  if (held) saveMyTeamProfile(held);
}

function retryPending(): void {
  void enqueue(async () => {
    if (readPending().size > 0) await pull();
  }).catch(() => {});
}

/**
 * Brings the account's profile into this browser, or sends the account the one
 * it never got, and resolves to the profile to show. Never rejects: when the
 * account can't be read, or nobody is signed in, that is this browser's copy.
 */
export async function loadMyTeamProfile(): Promise<MyTeamProfile> {
  // Adding the same listener again is a no-op, so this never stacks up.
  window.addEventListener("online", retryPending);
  await enqueue(pull).catch(() => {});
  return getMyTeamProfile();
}

/**
 * Sends the account a profile already saved in this browser, and keeps it to
 * try again if it doesn't arrive. Never rejects.
 */
export async function syncMyTeamProfile(profile: MyTeamProfile): Promise<MyTeamProfileSaveResult> {
  if (signedOut) {
    noteSignedOut(profile);
    return "signed-out";
  }
  notePending(profile);
  return enqueue(async (): Promise<MyTeamProfileSaveResult> => {
    // The account hasn't been read, or couldn't be, so whose it is isn't known yet.
    if (accountId === null && !signedOut) await pull();
    if (signedOut) return "signed-out";
    // A load that ran since has already sent it.
    if (isSame(held, profile) && !readPending().has(accountId ?? UNKNOWN_ACCOUNT)) return "saved";
    return send(profile);
  }).catch(() => "unsent" as const);
}
