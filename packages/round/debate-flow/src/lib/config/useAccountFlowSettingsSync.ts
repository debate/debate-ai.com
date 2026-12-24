"use client";

/**
 * Mirrors the flow editor's account-synced display/keymap settings
 * (`accountSettings.ts`) to the signed-in user's `/api/settings` row.
 *
 * localStorage stays the source of truth for a signed-out browser: a `401`
 * (or any network failure) leaves local settings untouched and disables the
 * push. When signed in, the account's saved values are applied once on mount,
 * then every later local change is pushed, debounced. A first sign-in with
 * nothing saved yet pushes the local values up instead.
 *
 * Because the account wins on the next mount, a change that never reached it
 * would be undone there. So a setting changed while the account is still
 * loading keeps its local value and is pushed; a change still waiting out the
 * debounce is sent when the editor closes or the page is hidden; and a push
 * that failed is sent again with the next settings change, when the browser is
 * back online, or on the way out.
 */

import { useEffect } from "react";

import { accountSettingsOf, useFlowStore } from "../store/useFlowStore";
import { normalizeFlowEditorSettingsPatch, type FlowEditorAccountSettingsPayload } from "./accountSettings";

export const ACCOUNT_SETTINGS_PUSH_DEBOUNCE_MS = 800;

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
        let unsubscribe: (() => void) | null = null;
        const initial = accountSettingsOf(useFlowStore.getState());
        /**
         * What the account holds once every push in flight lands. A key goes
         * missing when its push failed: the write may or may not have landed,
         * so the account's value is unknown and the key is always sent again.
         */
        let synced: FlowEditorAccountSettingsPayload = initial;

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
                if (!res.ok && res.status !== 400) failed();
            }, failed);
        };
        const onOnline = () => push();
        const onLeave = () => push(true);
        const onVisibilityChange = () => {
            if (document.visibilityState === "hidden") push(true);
        };

        void (async () => {
            try {
                const res = await fetch("/api/settings");
                if (!res.ok || cancelled) return;
                const payload = (await res.json()) as { flowEditorSettings?: unknown };
                if (cancelled) return;
                const saved = normalizeFlowEditorSettingsPatch(payload.flowEditorSettings ?? {}).valid;
                if (Object.keys(saved).length > 0) {
                    const editedWhileLoading = Object.keys(
                        changedAccountSettings(initial, accountSettingsOf(useFlowStore.getState())),
                    ) as (keyof FlowEditorAccountSettingsPayload)[];
                    const adopted = { ...saved };
                    for (const key of editedWhileLoading) delete adopted[key];
                    useFlowStore.getState().applyAccountSettings(adopted);
                    synced = accountSettingsOf(useFlowStore.getState());
                    for (const key of editedWhileLoading) delete synced[key];
                } else {
                    synced = {};
                }
                push();

                let seen = accountSettingsOf(useFlowStore.getState());
                const unsubscribeStore = useFlowStore.subscribe(() => {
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
                window.addEventListener("online", onOnline);
                window.addEventListener("pagehide", onLeave);
                document.addEventListener("visibilitychange", onVisibilityChange);
                unsubscribe = () => {
                    unsubscribeStore();
                    window.removeEventListener("online", onOnline);
                    window.removeEventListener("pagehide", onLeave);
                    document.removeEventListener("visibilitychange", onVisibilityChange);
                    push(true);
                };
            } catch {
                // Signed out or offline - local settings stay authoritative.
            }
        })();

        return () => {
            cancelled = true;
            unsubscribe?.();
            if (timer) clearTimeout(timer);
        };
    }, []);
}
