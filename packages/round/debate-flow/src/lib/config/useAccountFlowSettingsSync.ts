"use client";

/**
 * Mirrors the flow editor's account-synced display/keymap settings
 * (`accountSettings.ts`) to the signed-in user's `/api/settings` row.
 *
 * localStorage stays the source of truth for a signed-out browser: a `401`
 * leaves local settings untouched and disables the push. When signed in, the
 * account's saved values are applied once on mount, then every later local
 * change is pushed, debounced. A first sign-in with nothing saved yet pushes
 * the local values up instead.
 *
 * Because the account wins on the next mount, a change that never reached it
 * would be undone there. So a setting changed while the account is still
 * loading keeps its local value and is pushed; a change still waiting out the
 * debounce is sent when the editor closes or the page is hidden; and a push
 * that failed is sent again with the next settings change, when the browser is
 * back online, or on the way out.
 *
 * A load that failed for a passing reason (no answer, 408, 429, 5xx) is tried
 * again with a growing delay and on `online`. Settings changed meanwhile keep
 * their local value, and are sent on the way out even if no load succeeded.
 *
 * What was sent but not confirmed is also kept in `localStorage`
 * (`pendingAccountSettings.ts`), so if the save on the way out fails too, the
 * next visit keeps the change and sends it again.
 */

import { useEffect } from "react";

import { accountSettingsOf, useFlowStore } from "../store/useFlowStore";
import { FLOW_ACCOUNT_SETTING_KEYS, normalizeFlowEditorSettingsPatch, type FlowEditorAccountSettingsPayload } from "./accountSettings";
import {
    claimUnknownPendingSettings,
    forgetUnknownPendingSettings,
    notePendingSettings,
    readPendingSettings,
    resolvePendingSettings,
    settingFingerprint,
    settlePendingSettings,
    UNKNOWN_ACCOUNT,
} from "./pendingAccountSettings";

export const ACCOUNT_SETTINGS_PUSH_DEBOUNCE_MS = 800;
/** Wait before the first retry of a failed load; doubles after each failed retry. */
export const ACCOUNT_SETTINGS_LOAD_RETRY_MS = 15_000;
export const ACCOUNT_SETTINGS_LOAD_MAX_RETRY_MS = 5 * 60_000;

/**
 * The account's saved flow settings and its id; `"refused"` when asking again
 * won't help (signed out), `"failed"` when it may.
 */
async function loadAccountSettings(): Promise<{ settings: unknown; accountId: string } | "refused" | "failed"> {
    try {
        const res = await fetch("/api/settings");
        if (!res.ok) return res.status === 408 || res.status === 429 || res.status >= 500 ? "failed" : "refused";
        const payload = (await res.json()) as { flowEditorSettings?: unknown } | null;
        return {
            settings: payload?.flowEditorSettings ?? {},
            accountId: res.headers.get("X-Account-Id") ?? UNKNOWN_ACCOUNT,
        };
    } catch {
        return "failed";
    }
}

/** The settings keys whose value differs between two payloads. */
export function changedAccountSettings(
    prev: FlowEditorAccountSettingsPayload,
    next: FlowEditorAccountSettingsPayload,
): FlowEditorAccountSettingsPayload {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(next) as (keyof FlowEditorAccountSettingsPayload)[]) {
        if (JSON.stringify(prev[key]) !== JSON.stringify(next[key])) out[key] = next[key];
    }
    return out as FlowEditorAccountSettingsPayload;
}

export function useAccountFlowSettingsSync(): void {
    useEffect(() => {
        let cancelled = false;
        let timer: ReturnType<typeof setTimeout> | null = null;
        let retryTimer: ReturnType<typeof setTimeout> | null = null;
        let retryMs = ACCOUNT_SETTINGS_LOAD_RETRY_MS;
        let loadState: "idle" | "loading" | "loaded" = "idle";
        let unsubscribeStore: (() => void) | null = null;
        const initial = accountSettingsOf(useFlowStore.getState());
        /**
         * What the account holds once every push in flight lands. A key goes
         * missing when its push failed: the write may or may not have landed,
         * so the account's value is unknown and the key is always sent again.
         */
        let synced: FlowEditorAccountSettingsPayload = initial;
        let accountId = UNKNOWN_ACCOUNT;
        /** What the account is known to hold, as fingerprints; empty until it has been read. */
        const held: Record<string, string> = {};

        const push = (leaving = false) => {
            if (timer) clearTimeout(timer);
            timer = null;
            // The route refuses a whole patch over one bad value, so an invalid
            // one must not hold back the rest.
            const patch = normalizeFlowEditorSettingsPatch(
                changedAccountSettings(synced, accountSettingsOf(useFlowStore.getState())),
            ).valid;
            if (Object.keys(patch).length === 0) return;
            synced = { ...synced, ...patch };
            notePendingSettings(accountId, patch, held);
            const failed = () => {
                const next = { ...synced };
                for (const key of Object.keys(patch) as (keyof FlowEditorAccountSettingsPayload)[]) {
                    // A later push may already have sent a newer value.
                    if (next[key] === patch[key]) delete next[key];
                }
                synced = next;
            };
            void fetch("/api/settings", {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ flowEditorSettings: patch }),
                // Lets the request outlive the page.
                ...(leaving ? { keepalive: true } : {}),
            }).then((res) => {
                // A 400 would be refused again; anything else may pass later.
                if (!res.ok && res.status !== 400) return failed();
                settlePendingSettings(accountId, patch, res.ok);
                if (!res.ok) return;
                for (const key of Object.keys(patch) as (keyof FlowEditorAccountSettingsPayload)[]) {
                    // An older save answering late says nothing about a newer one.
                    if (synced[key] === patch[key]) held[key] = settingFingerprint(patch[key]);
                }
            }, failed);
        };
        const onOnline = () => {
            if (loadState === "loaded") push();
            else void load();
        };
        const onLeave = () => push(true);
        const onVisibilityChange = () => {
            if (document.visibilityState === "hidden") push(true);
        };
        const removeListeners = () => {
            window.removeEventListener("online", onOnline);
            window.removeEventListener("pagehide", onLeave);
            document.removeEventListener("visibilitychange", onVisibilityChange);
        };

        const load = async () => {
            if (loadState !== "idle") return;
            loadState = "loading";
            if (retryTimer) clearTimeout(retryTimer);
            retryTimer = null;
            // Read before asking too: a save from the editor's last visit can be
            // confirmed while an answer from before it landed is on its way.
            const pendingBefore = readPendingSettings();
            const payload = await loadAccountSettings();
            if (cancelled) return;
            if (payload === "refused") {
                // Signed out - local settings stay authoritative.
                cancelled = true;
                removeListeners();
                forgetUnknownPendingSettings();
                return;
            }
            if (payload === "failed") {
                loadState = "idle";
                retryTimer = setTimeout(() => void load(), retryMs);
                retryMs = Math.min(retryMs * 2, ACCOUNT_SETTINGS_LOAD_MAX_RETRY_MS);
                return;
            }
            loadState = "loaded";
            accountId = payload.accountId;
            claimUnknownPendingSettings(accountId);
            const saved = normalizeFlowEditorSettingsPatch(payload.settings).valid;
            for (const key of FLOW_ACCOUNT_SETTING_KEYS) {
                held[key] = settingFingerprint(saved[key as keyof FlowEditorAccountSettingsPayload]);
            }

            const current = accountSettingsOf(useFlowStore.getState());
            // Against `synced` too: a value sent while the page was hidden and
            // then put back equals `initial`, but the account holds the other one.
            const editedWhileLoading = Object.keys({
                ...changedAccountSettings(initial, current),
                ...changedAccountSettings(synced, current),
            }) as (keyof FlowEditorAccountSettingsPayload)[];
            const pending = {
                ...pendingBefore[UNKNOWN_ACCOUNT],
                ...pendingBefore[accountId],
                ...readPendingSettings()[accountId],
            };
            for (const key of editedWhileLoading) delete pending[key];
            const { keep, drop } = resolvePendingSettings(pending, saved);
            settlePendingSettings(accountId, drop, false);

            const adopted = { ...saved, ...keep };
            for (const key of editedWhileLoading) delete adopted[key];
            if (Object.keys(adopted).length > 0) useFlowStore.getState().applyAccountSettings(adopted);
            // An account with nothing saved yet gets every local value.
            synced = Object.keys(saved).length > 0 ? accountSettingsOf(useFlowStore.getState()) : {};
            for (const key of [...editedWhileLoading, ...Object.keys(keep)]) {
                delete synced[key as keyof FlowEditorAccountSettingsPayload];
            }
            push();

            let seen = accountSettingsOf(useFlowStore.getState());
            unsubscribeStore = useFlowStore.subscribe(() => {
                if (timer) clearTimeout(timer);
                timer = setTimeout(() => {
                    // The store also changes with every cell edit; a failed push
                    // must not be sent again each time one is typed.
                    const current = accountSettingsOf(useFlowStore.getState());
                    if (Object.keys(changedAccountSettings(seen, current)).length === 0) return;
                    seen = current;
                    push();
                }, ACCOUNT_SETTINGS_PUSH_DEBOUNCE_MS);
            });
        };

        window.addEventListener("online", onOnline);
        window.addEventListener("pagehide", onLeave);
        document.addEventListener("visibilitychange", onVisibilityChange);
        void load();

        return () => {
            if (retryTimer) clearTimeout(retryTimer);
            if (cancelled) return;
            cancelled = true;
            unsubscribeStore?.();
            removeListeners();
            push(true);
        };
    }, []);
}
