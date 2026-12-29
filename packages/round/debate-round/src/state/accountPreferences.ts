/**
 * @fileoverview The account side of the plain display preferences: debate
 * style, font size, colour theme, light/dark mode and font. The theme menus
 * (`useThemeState`), the docs' Appearance menu and `UserSettingsPanel` all load
 * and save them here.
 *
 * Each choice applies in this browser at once and is sent to `/api/settings`.
 * One the account hasn't confirmed (its save failed, or the account hadn't
 * answered yet) is kept in `localStorage`. Without that it would undo itself:
 * the account wins on the next page load, and it still holds the older value.
 *
 * Each entry also records what the account may have held when the choice was
 * made (`replaces`). If the account holds something else by the next load,
 * another device has chosen since, and that newer choice stands. No clocks are
 * compared across devices.
 *
 * Entries are filed by account, so one person's unsent choices aren't sent to
 * the next person who signs in. Signed out, nothing is recorded or sent.
 *
 * @module state/accountPreferences
 */

import { fetchUserSettings, saveUserSettings, type FullUserSettingsPayload } from "../round/user-settings-client";
import { usableColorTheme } from "./accountColorTheme";
import { isValidFontFamily } from "./fontSettings";
import { isValidThemeMode } from "./themeSettings";
import { isValidDebateStyleIndex, isValidFontSize } from "./userSettings";

const PENDING_KEY = "accountPreferences:pendingAccountChanges";

/** Where a choice is filed while the account hasn't been read, so its id isn't known. */
const UNKNOWN_ACCOUNT = "";

/** Each preference, and whether a stored value can still be applied and sent. */
const PREFERENCES = {
  debateStyle: isValidDebateStyleIndex,
  fontSize: isValidFontSize,
  // A custom theme deleted since it was picked can't be shown, so it isn't sent.
  colorTheme: (value: unknown) => typeof value === "string" && usableColorTheme(value) !== null,
  themeMode: isValidThemeMode,
  fontFamily: isValidFontFamily,
} as const;

type PreferenceKey = keyof typeof PREFERENCES;
type PreferenceValue = string | number | null;
export type AccountPreferencesPatch = Partial<Pick<FullUserSettingsPayload, PreferenceKey>>;
type AccountSettings = FullUserSettingsPayload & { accountId?: string };

const PREFERENCE_KEYS = Object.keys(PREFERENCES) as PreferenceKey[];

type PendingChoice = {
  value: PreferenceValue;
  /** Every value the account may have held before this one. Absent when the account was never read. */
  replaces?: PreferenceValue[];
};
type PendingChoices = Partial<Record<PreferenceKey, PendingChoice>>;

/** The signed-in account's id, or `null` while it hasn't been read (or there is none). */
let accountId: string | null = null;
let signedOut = false;
/** What that account is known to hold. */
let held: Partial<Record<PreferenceKey, PreferenceValue>> = {};
/** Counts loads begun and saves confirmed, to tell a load that was overtaken by a save. */
let clock = 0;
let confirmed: Partial<Record<PreferenceKey, { value: PreferenceValue; at: number }>> = {};
/** Tail of the one-at-a-time save queue, so an older choice can't land after a newer one. Never rejects. */
let queue: Promise<unknown> = Promise.resolve();
const settledListeners = new Set<() => void>();

/** Clears what this page knows about the account, as a reload would. */
export function resetAccountPreferencesForTests(): void {
  accountId = null;
  signedOut = false;
  held = {};
  clock = 0;
  confirmed = {};
  queue = Promise.resolve();
  settledListeners.clear();
  if (typeof window !== "undefined") window.removeEventListener("online", retryPending);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readPending(): Map<string, PendingChoices> {
  const all = new Map<string, PendingChoices>();
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null");
    if (!isRecord(parsed)) return all;
    for (const [id, stored] of Object.entries(parsed)) {
      if (!isRecord(stored)) continue;
      const choices: PendingChoices = {};
      for (const key of PREFERENCE_KEYS) {
        const entry = stored[key];
        if (!isRecord(entry) || !PREFERENCES[key](entry.value)) continue;
        choices[key] = {
          value: entry.value as PreferenceValue,
          ...(Array.isArray(entry.replaces) ? { replaces: entry.replaces as PreferenceValue[] } : {}),
        };
      }
      if (Object.keys(choices).length > 0) all.set(id, choices);
    }
  } catch {
    // Unreadable: nothing pending.
  }
  return all;
}

function updatePending(change: (all: Map<string, PendingChoices>) => void): void {
  try {
    const all = readPending();
    change(all);
    for (const [id, choices] of all) if (Object.keys(choices).length === 0) all.delete(id);
    if (all.size === 0) localStorage.removeItem(PENDING_KEY);
    else localStorage.setItem(PENDING_KEY, JSON.stringify(Object.fromEntries(all)));
  } catch {
    // Storage full or blocked: the choice is still sent once, just not retried.
  }
}

function patchEntries(patch: AccountPreferencesPatch): [PreferenceKey, PreferenceValue][] {
  return PREFERENCE_KEYS.flatMap((key) => {
    const value = patch[key];
    return value === undefined ? [] : [[key, value] as [PreferenceKey, PreferenceValue]];
  });
}

function notePending(patch: AccountPreferencesPatch): void {
  updatePending((all) => {
    const id = accountId ?? UNKNOWN_ACCOUNT;
    const choices = all.get(id) ?? {};
    for (const [key, value] of patchEntries(patch)) {
      const earlier = choices[key];
      if (!earlier) {
        choices[key] = { value, ...(accountId === null ? {} : { replaces: [held[key] ?? null] }) };
      } else if (earlier.value !== value) {
        // The earlier save may have landed without its answer arriving.
        choices[key] = { value, ...(earlier.replaces ? { replaces: [...earlier.replaces, earlier.value] } : {}) };
      }
    }
    all.set(id, choices);
  });
}

/** Forgets choices the server answered, unless a newer one was made while they were on their way. */
function clearPending(id: string, sent: AccountPreferencesPatch): void {
  updatePending((all) => {
    const choices = all.get(id);
    if (!choices) return;
    for (const [key, value] of patchEntries(sent)) if (choices[key]?.value === value) delete choices[key];
  });
}

function enqueue<T>(request: () => Promise<T>): Promise<T> {
  const result = queue.then(request);
  queue = result.catch(() => {});
  return result;
}

/** Tells listeners when the account has every choice made here. */
function notifyIfSettled(): void {
  if (accountId === null || readPending().has(accountId)) return;
  for (const listener of settledListeners) listener();
}

async function send(patch: AccountPreferencesPatch): Promise<FullUserSettingsPayload> {
  const id = accountId ?? UNKNOWN_ACCOUNT;
  try {
    const saved = await saveUserSettings(patch);
    const at = ++clock;
    for (const [key, value] of patchEntries(patch)) {
      held[key] = value;
      confirmed[key] = { value, at };
    }
    clearPending(id, patch);
    notifyIfSettled();
    return saved;
  } catch (error) {
    if (!isPreferenceSaveRetried(error)) clearPending(id, patch);
    throw error;
  }
}

/** Reads the account and lays the choices it never got over its answer. */
async function read(): Promise<AccountSettings | null> {
  const startedAt = ++clock;
  const remote = await fetchUserSettings();
  signedOut = remote === null;
  if (!remote) {
    accountId = null;
    updatePending((all) => all.delete(UNKNOWN_ACCOUNT));
    return null;
  }

  const id = remote.accountId ?? UNKNOWN_ACCOUNT;
  if (accountId !== null && accountId !== id) confirmed = {};
  accountId = id;
  const shown: Record<string, unknown> = { ...remote };
  for (const key of PREFERENCE_KEYS) {
    const since = confirmed[key];
    if (since && since.at > startedAt) shown[key] = since.value;
    held[key] = (shown[key] ?? null) as PreferenceValue;
  }

  updatePending((all) => {
    const unknown = all.get(UNKNOWN_ACCOUNT);
    if (unknown && id !== UNKNOWN_ACCOUNT) {
      all.set(id, { ...all.get(id), ...unknown });
      all.delete(UNKNOWN_ACCOUNT);
    }
    const choices = all.get(id);
    if (!choices) return;
    for (const key of PREFERENCE_KEYS) {
      const choice = choices[key];
      if (!choice) continue;
      const now = held[key] ?? null;
      const overtaken = now !== null && choice.replaces !== undefined && !choice.replaces.includes(now);
      if (now === choice.value || overtaken) delete choices[key];
      else shown[key] = choice.value;
    }
  });
  return shown as AccountSettings;
}

/** Sends the signed-in account every choice it hasn't confirmed. Resolves to whether there were any. */
async function sendPending(): Promise<boolean> {
  if (accountId === null) return false;
  const patch: Record<string, PreferenceValue> = {};
  for (const [key, choice] of Object.entries(readPending().get(accountId) ?? {})) patch[key] = choice.value;
  if (Object.keys(patch).length === 0) return false;
  await send(patch as AccountPreferencesPatch);
  return true;
}

/**
 * Reads the account again and sends what it hasn't confirmed. `nothing-to-send`
 * covers choices that got there another way, and ones another device has
 * replaced since. Rejects when the account can't be reached or refuses.
 */
export function retryAccountPreferences(): Promise<"sent" | "nothing-to-send" | "signed-out"> {
  return enqueue(async () => {
    if (readPending().size > 0) {
      if (!(await read())) return "signed-out";
      if (await sendPending()) return "sent";
    }
    notifyIfSettled();
    return "nothing-to-send";
  });
}

function retryPending(): void {
  void retryAccountPreferences().catch(() => {});
}

/** Whether an account has answered on this page, and was still signed in when last read. */
export function hasReadPreferenceAccount(): boolean {
  return accountId !== null;
}

/** Calls `listener` each time the account turns out to have every choice made here. Returns an unsubscribe. */
export function onAccountPreferencesSettled(listener: () => void): () => void {
  settledListeners.add(listener);
  return () => settledListeners.delete(listener);
}

/** Whether a save that threw `error` is kept to send again: anything but the server refusing the value. */
export function isPreferenceSaveRetried(error: unknown): boolean {
  return (error as { status?: unknown } | null)?.status !== 400;
}

/**
 * The account's settings as this browser should show them: a preference chosen
 * here that never reached the account stands over the account's older one, and
 * is sent again. `null` when signed out. Rejects when the account can't be read.
 */
export async function loadAccountPreferences(): Promise<AccountSettings | null> {
  // Adding the same listener again is a no-op, so this never stacks up.
  window.addEventListener("online", retryPending);
  const shown = await read();
  if (shown) void enqueue(sendPending).catch(() => {});
  return shown;
}

/**
 * Sends the account preferences already applied in this browser. Resolves to
 * the account's settings, or `null` when signed out. Rejects when the save
 * failed; unless the server refused the value, it is kept and sent again when
 * the connection returns or on the next page load.
 */
export async function saveAccountPreferences(patch: AccountPreferencesPatch): Promise<FullUserSettingsPayload | null> {
  if (signedOut) return null;
  notePending(patch);
  return enqueue(async () => {
    // The account hasn't been read, or couldn't be, so whose it is isn't known yet.
    if (accountId === null && !(await read())) return null;
    return send(patch);
  });
}
