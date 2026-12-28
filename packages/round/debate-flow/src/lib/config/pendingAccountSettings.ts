/**
 * @fileoverview Flow editor settings changed in this browser that the account
 * hasn't confirmed, kept in `localStorage` so they outlive the page.
 *
 * Without it a setting whose save failed would undo itself: the account wins
 * when the editor next opens, and it still holds the older value.
 *
 * Each entry also records what the account held before the change (`base`). A
 * later visit compares it with what the account holds then: still the base, and
 * the change never arrived; anything else, and another device has chosen since,
 * so that newer choice stands. No clocks are compared. Entries are filed by
 * account, so one person's unsaved settings aren't sent to the next person who
 * signs in. Device-local bookkeeping, never synced itself.
 *
 * Corrupt or missing JSON reads as "nothing pending", and a refused write is
 * ignored: `useAccountFlowSettingsSync` also tracks unsent changes in memory
 * while the editor is open.
 *
 * @module lib/config/pendingAccountSettings
 */

import { normalizeFlowEditorSettingsPatch, type FlowEditorAccountSettingsPayload } from "./accountSettings";

const PENDING_ACCOUNT_SETTINGS_KEY = "ebb-account-settings-pending";

/** Where a change is filed while the account hasn't been read, so its id isn't known. */
export const UNKNOWN_ACCOUNT = "";

export interface PendingSetting {
    value: unknown;
    /**
     * What the account held before the change, as {@link settingFingerprint}.
     * Absent when that isn't known: the account was never read, or an earlier
     * save went unanswered and may or may not have landed.
     */
    base?: string;
}

export type PendingSettings = Record<string, PendingSetting>;
type PendingByAccount = Record<string, PendingSettings>;

/** A setting's value as comparable text; `""` when the account has none saved. */
export function settingFingerprint(value: unknown): string {
    return value === undefined ? "" : JSON.stringify(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Every account's unconfirmed settings. */
export function readPendingSettings(): PendingByAccount {
    if (typeof window === "undefined") return {};
    try {
        const parsed: unknown = JSON.parse(window.localStorage.getItem(PENDING_ACCOUNT_SETTINGS_KEY) ?? "null");
        if (!isRecord(parsed)) return {};
        const out: PendingByAccount = {};
        for (const [accountId, stored] of Object.entries(parsed)) {
            if (!isRecord(stored)) continue;
            const settings: PendingSettings = {};
            for (const [key, entry] of Object.entries(stored)) {
                if (!isRecord(entry) || !(key in normalizeFlowEditorSettingsPatch({ [key]: entry.value }).valid)) continue;
                settings[key] = {
                    value: entry.value,
                    ...(typeof entry.base === "string" ? { base: entry.base } : {}),
                };
            }
            out[accountId] = settings;
        }
        return out;
    } catch {
        return {};
    }
}

function update(change: (all: PendingByAccount) => void): void {
    if (typeof window === "undefined") return;
    try {
        const all = readPendingSettings();
        change(all);
        for (const accountId of Object.keys(all)) {
            if (Object.keys(all[accountId]!).length === 0) delete all[accountId];
        }
        if (Object.keys(all).length === 0) window.localStorage.removeItem(PENDING_ACCOUNT_SETTINGS_KEY);
        else window.localStorage.setItem(PENDING_ACCOUNT_SETTINGS_KEY, JSON.stringify(all));
    } catch {
        // Storage full or blocked: the change is still sent from memory while the editor is open.
    }
}

/**
 * Records a patch about to be sent. `held` is what the account is known to
 * hold, as fingerprints; a key missing from it is recorded without a base.
 */
export function notePendingSettings(
    accountId: string,
    patch: FlowEditorAccountSettingsPayload,
    held: Readonly<Record<string, string>>,
): void {
    update((all) => {
        const settings = (all[accountId] ??= {});
        for (const [key, value] of Object.entries(patch)) {
            const earlier = settings[key];
            // Sending the same value again doesn't change what it replaced.
            if (earlier && settingFingerprint(earlier.value) === settingFingerprint(value)) continue;
            // An earlier value is still unanswered, so the account may hold either one.
            const base = earlier ? undefined : held[key];
            settings[key] = { value, ...(base === undefined ? {} : { base }) };
        }
    });
}

/**
 * Settles a patch the server answered. An entry for a newer value stays; when
 * the older one was `saved`, that is now what the newer one replaces.
 */
export function settlePendingSettings(accountId: string, patch: FlowEditorAccountSettingsPayload, saved: boolean): void {
    update((all) => {
        const settings = all[accountId];
        if (!settings) return;
        for (const [key, value] of Object.entries(patch)) {
            const entry = settings[key];
            if (!entry) continue;
            if (settingFingerprint(entry.value) === settingFingerprint(value)) delete settings[key];
            else if (saved) entry.base = settingFingerprint(value);
        }
    });
}

/** Files changes made before the account was known under it. */
export function claimUnknownPendingSettings(accountId: string): void {
    if (accountId === UNKNOWN_ACCOUNT) return;
    update((all) => {
        const unknown = all[UNKNOWN_ACCOUNT];
        if (!unknown) return;
        all[accountId] = { ...all[accountId], ...unknown };
        delete all[UNKNOWN_ACCOUNT];
    });
}

/** Drops changes filed under no account: the browser turned out to be signed out. */
export function forgetUnknownPendingSettings(): void {
    update((all) => {
        delete all[UNKNOWN_ACCOUNT];
    });
}

/**
 * Splits pending settings by what the account holds now: `keep` never reached
 * it and still applies; `drop` either landed after all or was overtaken by a
 * change made on another device.
 */
export function resolvePendingSettings(
    pending: PendingSettings,
    saved: FlowEditorAccountSettingsPayload,
): { keep: FlowEditorAccountSettingsPayload; drop: FlowEditorAccountSettingsPayload } {
    const keep: Record<string, unknown> = {};
    const drop: Record<string, unknown> = {};
    for (const [key, { value, base }] of Object.entries(pending)) {
        const now = settingFingerprint((saved as Record<string, unknown>)[key]);
        const landed = now === settingFingerprint(value);
        const untouched = base === undefined || now === "" || now === base;
        (!landed && untouched ? keep : drop)[key] = value;
    }
    return { keep: keep as FlowEditorAccountSettingsPayload, drop: drop as FlowEditorAccountSettingsPayload };
}
