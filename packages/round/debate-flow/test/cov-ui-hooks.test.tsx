// @vitest-environment jsdom
/**
 * App-wide effect hooks: the keymap dispatcher, settings shortcut, desktop
 * menu bridge, bridge host, invite watch, theme sync, account settings sync,
 * and the settings sync client.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const desk = vi.hoisted(() => ({ on: true }));
vi.mock("../src/lib/update/adapter", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    isDesktop: () => desk.on,
}));

const cmd = vi.hoisted(() => ({ executeCommand: vi.fn() }));
vi.mock("../src/lib/commands/commands", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    executeCommand: cmd.executeCommand,
}));

const events = vi.hoisted(() => ({
    handlers: new Map<string, (payload: unknown) => void>(),
    unlisten: vi.fn(),
    resolveListen: null as null | (() => void),
    deferListen: false,
    rejectListen: false,
}));
vi.mock("../src/lib/windowEvents", () => ({
    listenHere: vi.fn((name: string, handler: (p: unknown) => void) => {
        events.handlers.set(name, handler);
        if (events.rejectListen) return Promise.reject(new Error("no listener"));
        if (events.deferListen) {
            return new Promise<() => void>((resolve) => {
                events.resolveListen = () => resolve(events.unlisten);
            });
        }
        return Promise.resolve(events.unlisten);
    }),
}));

const core = vi.hoisted(() => ({ invoke: vi.fn(async (_cmd: string, _args?: unknown) => undefined as unknown) }));
vi.mock("@tauri-apps/api/core", () => core);

const menuDispatch = vi.hoisted(() => ({ dispatchMenuCommand: vi.fn() }));
vi.mock("../src/lib/keymap/menuDispatch", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    dispatchMenuCommand: menuDispatch.dispatchMenuCommand,
}));

const inbound = vi.hoisted(() => ({ handleBridgeRequest: vi.fn((_r: string, _b: unknown) => ({ ok: true })) }));
vi.mock("../src/lib/bridge/inbound", () => inbound);

const runtime = vi.hoisted(() => ({ syncInviteWatch: vi.fn(async () => {}), endSession: vi.fn(async () => {}) }));
vi.mock("../src/lib/collab/runtime", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...runtime,
}));

import InviteWatch from "../src/components/collab/share/InviteWatch";
import { useBridgeHost } from "../src/lib/bridge/useBridgeHost";
import {
    ACCOUNT_SETTINGS_LOAD_MAX_RETRY_MS,
    ACCOUNT_SETTINGS_LOAD_RETRY_MS,
    ACCOUNT_SETTINGS_PUSH_DEBOUNCE_MS,
    changedAccountSettings,
    useAccountFlowSettingsSync,
} from "../src/lib/config/useAccountFlowSettingsSync";
import { useInviteWatch } from "../src/lib/collab/useInviteWatch";
import {
    restoreMenuAccelerators,
    suspendMenuAccelerators,
    useDesktopMenu,
} from "../src/lib/keymap/useDesktopMenu";
import { effectiveKeymap, useKeymap } from "../src/lib/keymap/useKeymap";
import { useSettingsShortcut } from "../src/lib/keymap/useSettingsShortcut";
import { setEbbKeyScope } from "../src/lib/keymap/scope";
import { isMacPlatform } from "../src/lib/platform";
import { fetchFlowEditorSettings, saveFlowEditorSettings } from "../src/lib/store/flow-editor-settings-sync-client";
import { useFlowStore } from "../src/lib/store/useFlowStore";
import { setEbbThemeScope } from "../src/lib/theme/themeScope";
import { useThemeSync } from "../src/lib/theme/useThemeSync";

import { flush, mount, type Mounted } from "./helpers/mount";

let mounted: Mounted | undefined;
const state = () => useFlowStore.getState();
const MOD = isMacPlatform() ? { metaKey: true } : { ctrlKey: true };

function Hook({ use }: { use: () => void }) {
    use();
    return null;
}
const run = async (use: () => void) => {
    mounted = await mount(<Hook use={use} />);
};

function press(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
    const ev = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(ev);
    return ev;
}

beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    desk.on = true;
    events.handlers.clear();
    events.deferListen = false;
    events.rejectListen = false;
    useFlowStore.setState(useFlowStore.getInitialState(), true);
});

afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
    setEbbKeyScope(null);
    setEbbThemeScope(null);
    document.body.innerHTML = "";
    document.documentElement.className = "";
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe("useKeymap", () => {
    it("runs the command bound to a chord and prevents the browser default", async () => {
        await run(useKeymap);
        const ev = press(document.body, { key: "s", ...MOD });
        expect(cmd.executeCommand).toHaveBeenCalledWith("flow.save");
        expect(ev.defaultPrevented).toBe(true);
    });

    it("ignores unbound chords and plain typing", async () => {
        await run(useKeymap);
        const ev = press(document.body, { key: "q" });
        press(document.body, { key: "F13" });
        expect(cmd.executeCommand).not.toHaveBeenCalled();
        expect(ev.defaultPrevented).toBe(false);
    });

    it("blocks reserved browser chords in the capture phase even when no command resolves", async () => {
        await run(useKeymap);
        const ev = press(document.body, { key: "p", ...MOD });
        expect(ev.defaultPrevented).toBe(true);
    });

    it("honors user overrides in the effective keymap", async () => {
        await run(useKeymap);
        await flush(() => state().setKeymapOverride("flow.save", "F9"));
        expect(effectiveKeymap().bindings["F9"]).toBe("flow.save");
        press(document.body, { key: "F9" });
        expect(cmd.executeCommand).toHaveBeenCalledWith("flow.save");
    });

    it("lets native editing chords through inside a text field", async () => {
        await run(useKeymap);
        const field = document.body.appendChild(document.createElement("input"));
        const ev = press(field, { key: "z", ...MOD });
        expect(cmd.executeCommand).not.toHaveBeenCalled();
        expect(ev.defaultPrevented).toBe(false);
    });

    it("ignores bare keys typed in a text field but runs modifier chords", async () => {
        await run(useKeymap);
        await flush(() => state().setKeymapOverride("sheet.rename", "F9"));
        const field = document.body.appendChild(document.createElement("input"));
        press(field, { key: "F9" });
        expect(cmd.executeCommand).not.toHaveBeenCalled();
        press(field, { key: ",", ...MOD });
        expect(cmd.executeCommand).toHaveBeenCalledWith("settings.open");
    });

    it("keeps grid-scoped commands out of chrome fields but allows them in the cell editor", async () => {
        await run(useKeymap);
        const chrome = document.body.appendChild(document.createElement("input"));
        press(chrome, { key: "b", ...MOD });
        expect(cmd.executeCommand).not.toHaveBeenCalled();

        const editor = document.body.appendChild(document.createElement("textarea"));
        editor.classList.add("handsontableInput");
        press(editor, { key: "b", ...MOD });
        expect(cmd.executeCommand).toHaveBeenCalledWith("format.toggleBold");
    });

    it("resolves two-key sequences and abandons a prefix that does not complete", async () => {
        await run(useKeymap);
        await flush(() => state().setKeymapOverride("sheet.next", "g n"));
        const first = press(document.body, { key: "g" });
        expect(first.defaultPrevented).toBe(true);
        expect(cmd.executeCommand).not.toHaveBeenCalled();
        press(document.body, { key: "n" });
        expect(cmd.executeCommand).toHaveBeenCalledWith("sheet.next");

        cmd.executeCommand.mockClear();
        press(document.body, { key: "g" });
        press(document.body, { key: "x" });
        press(document.body, { key: "n" });
        expect(cmd.executeCommand).not.toHaveBeenCalled();
    });

    it("clears a pending prefix when focus lands in a text field", async () => {
        await run(useKeymap);
        await flush(() => state().setKeymapOverride("sheet.next", "g n"));
        press(document.body, { key: "g" });
        const field = document.body.appendChild(document.createElement("input"));
        press(field, { key: "a" });
        press(document.body, { key: "n" });
        expect(cmd.executeCommand).not.toHaveBeenCalled();
    });

    it("only responds to keys originating inside the registered scope", async () => {
        const scope = document.body.appendChild(document.createElement("div"));
        const outside = document.body.appendChild(document.createElement("div"));
        setEbbKeyScope(scope);
        await run(useKeymap);
        const out = press(outside, { key: "s", ...MOD });
        expect(cmd.executeCommand).not.toHaveBeenCalled();
        expect(out.defaultPrevented).toBe(false);
        press(scope, { key: "s", ...MOD });
        expect(cmd.executeCommand).toHaveBeenCalledWith("flow.save");
    });

    it("stops listening after unmount", async () => {
        await run(useKeymap);
        await mounted!.unmount();
        mounted = undefined;
        press(document.body, { key: "s", ...MOD });
        expect(cmd.executeCommand).not.toHaveBeenCalled();
    });
});

describe("useSettingsShortcut", () => {
    it("opens settings on the settings chord", async () => {
        await run(useSettingsShortcut);
        const ev = press(document.body, { key: ",", ...MOD });
        expect(cmd.executeCommand).toHaveBeenCalledWith("settings.open");
        expect(ev.defaultPrevented).toBe(true);
    });

    it("ignores other commands' chords", async () => {
        await run(useSettingsShortcut);
        press(document.body, { key: "s", ...MOD });
        expect(cmd.executeCommand).not.toHaveBeenCalled();
    });

    it("treats a bare rebound chord as typing inside a text field", async () => {
        await run(useSettingsShortcut);
        await flush(() => state().setKeymapOverride("settings.open", "F9"));
        const field = document.body.appendChild(document.createElement("input"));
        press(field, { key: "F9" });
        expect(cmd.executeCommand).not.toHaveBeenCalled();
        press(document.body, { key: "F9" });
        expect(cmd.executeCommand).toHaveBeenCalledWith("settings.open");
    });

    it("removes its listener on unmount", async () => {
        await run(useSettingsShortcut);
        await mounted!.unmount();
        mounted = undefined;
        press(document.body, { key: ",", ...MOD });
        expect(cmd.executeCommand).not.toHaveBeenCalled();
    });
});

describe("useDesktopMenu", () => {
    const rebuilds = () => core.invoke.mock.calls.filter((c) => c[0] === "rebuild_menu");

    it("does nothing off desktop", async () => {
        desk.on = false;
        await run(useDesktopMenu);
        await flush();
        expect(events.handlers.size).toBe(0);
        expect(core.invoke).not.toHaveBeenCalled();
    });

    it("forwards menu:command events to the dispatcher and unlistens on unmount", async () => {
        await run(useDesktopMenu);
        await flush();
        events.handlers.get("menu:command")!("flow.save");
        expect(menuDispatch.dispatchMenuCommand).toHaveBeenCalledWith("flow.save");
        await mounted!.unmount();
        mounted = undefined;
        expect(events.unlisten).toHaveBeenCalledTimes(1);
    });

    it("unlistens straight away when unmounted before the listener registered", async () => {
        events.deferListen = true;
        await run(useDesktopMenu);
        await mounted!.unmount();
        mounted = undefined;
        await flush(() => events.resolveListen!());
        expect(events.unlisten).toHaveBeenCalledTimes(1);
    });

    it("pushes accelerators on mount and only again when the overrides change", async () => {
        await run(useDesktopMenu);
        await flush();
        expect(rebuilds()).toHaveLength(1);
        const accels = (rebuilds()[0][1] as { accels: Record<string, string> }).accels;
        expect(accels).toBeTypeOf("object");

        await flush(() => state().setTooltips(!state().tooltips));
        await flush();
        expect(rebuilds()).toHaveLength(1);

        await flush(() => state().setKeymapOverride("flow.save", "F9"));
        await flush();
        expect(rebuilds()).toHaveLength(2);
        expect(JSON.stringify(rebuilds()[1][1])).not.toBe(JSON.stringify(rebuilds()[0][1]));
    });

    it("survives a failing menu rebuild", async () => {
        core.invoke.mockRejectedValueOnce(new Error("menu gone"));
        await run(useDesktopMenu);
        await flush();
        await flush(() => state().setKeymapOverride("flow.save", "F9"));
        await flush();
        expect(rebuilds().length).toBeGreaterThanOrEqual(2);
    });

    it("suspend blanks every accelerator and restore sends the effective map back", async () => {
        suspendMenuAccelerators();
        await flush();
        const blank = (rebuilds()[0][1] as { accels: Record<string, string> }).accels;
        expect(Object.values(blank).every((v) => v === "")).toBe(true);
        expect("selectAll" in blank).toBe(true);

        restoreMenuAccelerators();
        await flush();
        const restored = (rebuilds()[1][1] as { accels: Record<string, string> }).accels;
        expect(Object.values(restored).some((v) => v !== "")).toBe(true);
    });

    it("suspend and restore are no-ops off desktop", async () => {
        desk.on = false;
        suspendMenuAccelerators();
        restoreMenuAccelerators();
        await flush();
        expect(core.invoke).not.toHaveBeenCalled();
    });
});

describe("useBridgeHost", () => {
    it("replies to inbound bridge requests with the handler's response", async () => {
        await run(useBridgeHost);
        await flush();
        events.handlers.get("bridge:request")!({ id: "r1", route: "send", body: { a: 1 } });
        await flush();
        expect(inbound.handleBridgeRequest).toHaveBeenCalledWith("send", { a: 1 });
        expect(core.invoke).toHaveBeenCalledWith("bridge_reply", { id: "r1", response: { ok: true } });
    });

    it("swallows a failed reply and a failed listener registration", async () => {
        core.invoke.mockRejectedValueOnce(new Error("host gone"));
        await run(useBridgeHost);
        await flush();
        events.handlers.get("bridge:request")!({ id: "r2", route: "x", body: null });
        await flush();
        await mounted!.unmount();
        mounted = undefined;

        events.rejectListen = true;
        await run(useBridgeHost);
        await flush();
        expect(events.handlers.has("bridge:request")).toBe(true);
    });

    it("unlistens on unmount, immediately if it unmounts before registration", async () => {
        await run(useBridgeHost);
        await flush();
        await mounted!.unmount();
        mounted = undefined;
        expect(events.unlisten).toHaveBeenCalledTimes(1);

        events.deferListen = true;
        await run(useBridgeHost);
        await mounted!.unmount();
        mounted = undefined;
        await flush(() => events.resolveListen!());
        expect(events.unlisten).toHaveBeenCalledTimes(2);
    });

    it("is inert on web", async () => {
        desk.on = false;
        await run(useBridgeHost);
        await flush();
        expect(events.handlers.size).toBe(0);
    });
});

describe("useInviteWatch", () => {
    it("syncs once on mount without ending anything", async () => {
        await run(useInviteWatch);
        expect(runtime.syncInviteWatch).toHaveBeenCalledTimes(1);
        expect(runtime.endSession).not.toHaveBeenCalled();
    });

    it("re-syncs when listen or relay changes, and not for unrelated changes", async () => {
        await run(useInviteWatch);
        runtime.syncInviteWatch.mockClear();
        await flush(() => state().setTooltips(!state().tooltips));
        expect(runtime.syncInviteWatch).not.toHaveBeenCalled();
        await flush(() => state().setCollabListenEnabled(!state().collabListenEnabled));
        expect(runtime.syncInviteWatch).toHaveBeenCalledTimes(1);
        await flush(() => state().setCollabRelayEnabled(!state().collabRelayEnabled));
        expect(runtime.syncInviteWatch).toHaveBeenCalledTimes(2);
    });

    it("ends the running session when the master switch goes off", async () => {
        await flush(() => state().setCollabEnabled(true));
        await run(useInviteWatch);
        runtime.syncInviteWatch.mockClear();
        await flush(() => state().setCollabEnabled(false));
        expect(runtime.endSession).toHaveBeenCalledTimes(1);
        expect(runtime.syncInviteWatch).not.toHaveBeenCalled();
        await flush(() => state().setCollabEnabled(true));
        expect(runtime.syncInviteWatch).toHaveBeenCalledTimes(1);
    });

    it("stops watching on unmount and is inert on web", async () => {
        await run(useInviteWatch);
        await mounted!.unmount();
        mounted = undefined;
        runtime.syncInviteWatch.mockClear();
        await flush(() => state().setCollabListenEnabled(!state().collabListenEnabled));
        expect(runtime.syncInviteWatch).not.toHaveBeenCalled();

        desk.on = false;
        runtime.syncInviteWatch.mockClear();
        await run(useInviteWatch);
        expect(runtime.syncInviteWatch).not.toHaveBeenCalled();
    });
});

describe("InviteWatch", () => {
    it("mounts the watcher and renders nothing", async () => {
        mounted = await mount(<InviteWatch />);
        expect(mounted.container.innerHTML).toBe("");
        expect(runtime.syncInviteWatch).toHaveBeenCalledTimes(1);
    });
});

describe("useThemeSync", () => {
    function stubMedia(initial: boolean) {
        const listeners = new Set<() => void>();
        const media = {
            matches: initial,
            addEventListener: (_: string, fn: () => void) => listeners.add(fn),
            removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
        };
        vi.stubGlobal("matchMedia", () => media);
        window.matchMedia = (() => media) as never;
        return {
            media,
            listeners,
            flip(next: boolean) {
                media.matches = next;
                listeners.forEach((fn) => fn());
            },
        };
    }
    const isDark = () => document.documentElement.classList.contains("dark");

    it("follows the explicit theme and re-applies when it changes", async () => {
        stubMedia(false);
        await flush(() => state().setTheme("dark"));
        await run(useThemeSync);
        expect(isDark()).toBe(true);
        await flush(() => state().setTheme("light"));
        expect(isDark()).toBe(false);
    });

    it("tracks OS appearance live while the mode is system", async () => {
        const ctl = stubMedia(false);
        await flush(() => state().setTheme("system"));
        await run(useThemeSync);
        expect(isDark()).toBe(false);
        await flush(() => ctl.flip(true));
        expect(isDark()).toBe(true);
        await mounted!.unmount();
        mounted = undefined;
        expect(ctl.listeners.size).toBe(0);
    });

    it("toggles the class on the embed's scope element instead of <html>", async () => {
        stubMedia(true);
        const scope = document.body.appendChild(document.createElement("div"));
        setEbbThemeScope(scope);
        await flush(() => state().setTheme("system"));
        await run(useThemeSync);
        expect(scope.classList.contains("dark")).toBe(true);
        expect(isDark()).toBe(false);
    });
});

describe("changedAccountSettings", () => {
    it("returns only the keys whose value differs, comparing nested values by content", () => {
        expect(
            changedAccountSettings(
                { tooltips: true, keymapOverrides: { a: "x" }, theme: "dark" },
                { tooltips: false, keymapOverrides: { a: "x" }, theme: "dark" },
            ),
        ).toEqual({ tooltips: false });
        expect(changedAccountSettings({ keymapOverrides: { a: "x" } }, { keymapOverrides: { a: "y" } })).toEqual({
            keymapOverrides: { a: "y" },
        });
        expect(changedAccountSettings({ tooltips: true }, { tooltips: true })).toEqual({});
    });
});

describe("useAccountFlowSettingsSync", () => {
    const json = (body: unknown, ok = true, accountId = "user-a") =>
        ({
            ok,
            status: ok ? 200 : 401,
            headers: new Headers({ "X-Account-Id": accountId }),
            json: async () => body,
        }) as unknown as Response;
    let fetchMock: ReturnType<typeof vi.fn>;
    const puts = () => fetchMock.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === "PUT");

    beforeEach(() => {
        fetchMock = vi.fn();
        vi.stubGlobal("fetch", fetchMock);
    });

    it("applies the account's saved settings once", async () => {
        fetchMock.mockResolvedValue(json({ flowEditorSettings: { tooltips: false, theme: "dark" } }));
        await run(useAccountFlowSettingsSync);
        await flush();
        expect(state().tooltips).toBe(false);
        expect(state().theme).toBe("dark");
        expect(puts()).toHaveLength(0);
    });

    it("pushes the local values up when the account has nothing saved", async () => {
        fetchMock.mockResolvedValue(json({}));
        await run(useAccountFlowSettingsSync);
        await flush();
        expect(puts()).toHaveLength(1);
        const body = JSON.parse((puts()[0][1] as RequestInit).body as string);
        expect(body.flowEditorSettings.tooltips).toBe(true);
    });

    it("stays local when signed out or the request fails", async () => {
        fetchMock.mockResolvedValue(json({}, false));
        await run(useAccountFlowSettingsSync);
        await flush();
        await flush(() => state().setTooltips(false));
        expect(puts()).toHaveLength(0);
        await mounted!.unmount();
        mounted = undefined;

        fetchMock.mockRejectedValue(new Error("offline"));
        await run(useAccountFlowSettingsSync);
        await flush();
        await flush(() => state().setTooltips(true));
        expect(puts()).toHaveLength(0);
    });

    it("debounces later local changes and sends only what changed", async () => {
        fetchMock.mockResolvedValue(json({ flowEditorSettings: { rfdVim: true } }));
        await run(useAccountFlowSettingsSync);
        await flush();
        vi.useFakeTimers();
        await flush(() => state().setTooltips(false));
        await flush(() => state().setScrollZoom(false));
        expect(puts()).toHaveLength(0);
        await flush(() => vi.advanceTimersByTime(ACCOUNT_SETTINGS_PUSH_DEBOUNCE_MS + 1));
        expect(puts()).toHaveLength(1);
        const body = JSON.parse((puts()[0][1] as RequestInit).body as string);
        expect(body).toEqual({ flowEditorSettings: { tooltips: false, scrollZoom: false } });

        await flush(() => state().setTooltips(false));
        await flush(() => vi.advanceTimersByTime(ACCOUNT_SETTINGS_PUSH_DEBOUNCE_MS + 1));
        expect(puts()).toHaveLength(1);
    });

    /** An account holding `saved`, whose PUTs answer with `status` until it's changed. */
    const account = (saved: Record<string, unknown>) => {
        const server = { status: 200, saved };
        fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
            if (init?.method !== "PUT") return json({ flowEditorSettings: server.saved });
            if (server.status === 0) throw new Error("down");
            const ok = server.status === 200;
            if (ok) Object.assign(server.saved, JSON.parse(init.body as string).flowEditorSettings);
            return { ok, status: server.status } as Response;
        });
        return server;
    };
    const sent = (i: number) => JSON.parse((puts()[i][1] as RequestInit).body as string).flowEditorSettings;
    const settle = () => flush(() => vi.advanceTimersByTimeAsync(ACCOUNT_SETTINGS_PUSH_DEBOUNCE_MS + 1));

    it("saves a change made just before the editor closes, so reopening keeps it", async () => {
        const server = account({ tooltips: true });
        await run(useAccountFlowSettingsSync);
        await flush();
        await flush(() => state().setTooltips(false));
        await mounted!.unmount();
        mounted = undefined;
        expect(puts()).toHaveLength(1);
        expect((puts()[0][1] as RequestInit).keepalive).toBe(true);
        expect(server.saved.tooltips).toBe(false);

        await run(useAccountFlowSettingsSync);
        await flush();
        expect(state().tooltips).toBe(false);
    });

    it("sends a waiting change when the page is hidden, and nothing when none is waiting", async () => {
        account({ tooltips: true });
        await run(useAccountFlowSettingsSync);
        await flush();
        await flush(() => window.dispatchEvent(new Event("pagehide")));
        expect(puts()).toHaveLength(0);

        const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
        await flush(() => state().setTooltips(false));
        await flush(() => document.dispatchEvent(new Event("visibilitychange")));
        await flush(() => window.dispatchEvent(new Event("pagehide")));
        visibility.mockRestore();
        expect(puts()).toHaveLength(1);
        expect(sent(0)).toEqual({ tooltips: false });
    });

    it.each([0, 401, 503])("sends a failed push (%s) again with the next settings change", async (status) => {
        const server = account({ rfdVim: true });
        await run(useAccountFlowSettingsSync);
        await flush();
        vi.useFakeTimers();
        server.status = status;
        await flush(() => state().setTooltips(false));
        await settle();
        expect(puts()).toHaveLength(1);

        // Editing the flow itself isn't a settings change.
        await flush(() => state().setSettingsOpen(true));
        await settle();
        expect(puts()).toHaveLength(1);

        server.status = 200;
        await flush(() => state().setScrollZoom(false));
        await settle();
        expect(sent(1)).toEqual({ tooltips: false, scrollZoom: false });
    });

    it("sends a failed push again when the browser is back online, once", async () => {
        const server = account({ rfdVim: true });
        await run(useAccountFlowSettingsSync);
        await flush();
        vi.useFakeTimers();
        server.status = 0;
        await flush(() => state().setTooltips(false));
        await settle();
        server.status = 200;
        await flush(() => window.dispatchEvent(new Event("online")));
        await flush(() => window.dispatchEvent(new Event("online")));
        expect(puts()).toHaveLength(2);
        expect(sent(1)).toEqual({ tooltips: false });
    });

    it("doesn't send a refused patch (400) again", async () => {
        const server = account({ rfdVim: true });
        await run(useAccountFlowSettingsSync);
        await flush();
        vi.useFakeTimers();
        server.status = 400;
        await flush(() => state().setTooltips(false));
        await settle();
        await flush(() => window.dispatchEvent(new Event("online")));
        expect(puts()).toHaveLength(1);
    });

    it("sends a setting put back while the first save is still in flight", async () => {
        const answers: ((r: Response) => void)[] = [];
        fetchMock.mockImplementation((_url: string, init?: RequestInit) =>
            init?.method === "PUT"
                ? new Promise<Response>((r) => answers.push(r))
                : Promise.resolve(json({ flowEditorSettings: { tooltips: true } })),
        );
        await run(useAccountFlowSettingsSync);
        await flush();
        vi.useFakeTimers();
        await flush(() => state().setTooltips(false));
        await settle();
        await flush(() => state().setTooltips(true));
        await settle();
        expect(puts()).toHaveLength(2);
        expect(sent(1)).toEqual({ tooltips: true });

        // The older save failing doesn't make the newer one unsent.
        await flush(() => answers[1]!(json({})));
        await flush(() => answers[0]!({ ok: false, status: 503 } as Response));
        await flush(() => window.dispatchEvent(new Event("online")));
        expect(puts()).toHaveLength(2);
    });

    it("keeps and saves a setting changed while the account was loading", async () => {
        let answer!: (r: Response) => void;
        fetchMock.mockImplementation((_url: string, init?: RequestInit) =>
            init?.method === "PUT" ? Promise.resolve(json({})) : new Promise<Response>((r) => (answer = r)),
        );
        await run(useAccountFlowSettingsSync);
        await flush(() => state().setTooltips(false));
        await flush(() => answer(json({ flowEditorSettings: { tooltips: true, rfdVim: true } })));
        expect(state().tooltips).toBe(false);
        expect(state().rfdVim).toBe(true);
        expect(puts()).toHaveLength(1);
        expect(sent(0)).toEqual({ tooltips: false });
    });

    it("leaves an invalid value out instead of having the whole patch refused", async () => {
        account({ rfdVim: true });
        await run(useAccountFlowSettingsSync);
        await flush();
        vi.useFakeTimers();
        await flush(() => useFlowStore.setState({ affColor: "red", tooltips: false }));
        await settle();
        expect(sent(0)).toEqual({ tooltips: false });
    });

    /** An account whose reads fail with `status` (0: no answer, 200: unreadable body) while `down`. */
    const flakyAccount = (saved: Record<string, unknown>, status: number) => {
        const server = { down: true, saved };
        fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
            if (init?.method === "PUT") {
                Object.assign(server.saved, JSON.parse(init.body as string).flowEditorSettings);
                return json({});
            }
            if (!server.down) return json({ flowEditorSettings: { ...server.saved } });
            if (status === 0) throw new Error("offline");
            return { ok: status === 200, status, json: async () => Promise.reject(new Error("html")) } as Response;
        });
        return server;
    };
    const gets = () => fetchMock.mock.calls.length - puts().length;
    const wait = (ms: number) => flush(() => vi.advanceTimersByTimeAsync(ms));

    it.each([0, 200, 408, 429, 503])(
        "reads the account again after a failed load (%s), keeping and saving what changed meanwhile",
        async (status) => {
            const server = flakyAccount({ tooltips: true, rfdVim: true }, status);
            vi.useFakeTimers();
            await run(useAccountFlowSettingsSync);
            await flush(() => state().setTooltips(false));
            expect(puts()).toHaveLength(0);

            server.down = false;
            await wait(ACCOUNT_SETTINGS_LOAD_RETRY_MS);
            expect(state().tooltips).toBe(false);
            expect(state().rfdVim).toBe(true);
            expect(sent(0)).toEqual({ tooltips: false });

            // Later changes are saved as usual.
            await flush(() => state().setScrollZoom(false));
            await settle();
            expect(sent(1)).toEqual({ scrollZoom: false });
            expect(gets()).toBe(2);
        },
    );

    it("waits longer after each failed load, up to a limit, and reads at once when back online", async () => {
        const server = flakyAccount({ tooltips: false }, 503);
        vi.useFakeTimers();
        await run(useAccountFlowSettingsSync);
        await wait(ACCOUNT_SETTINGS_LOAD_RETRY_MS);
        expect(gets()).toBe(2);
        await wait(ACCOUNT_SETTINGS_LOAD_RETRY_MS);
        expect(gets()).toBe(2);
        await wait(ACCOUNT_SETTINGS_LOAD_RETRY_MS);
        expect(gets()).toBe(3);
        await wait(60 * 60_000);
        const before = gets();
        await wait(ACCOUNT_SETTINGS_LOAD_MAX_RETRY_MS);
        expect(gets()).toBe(before + 1);

        server.down = false;
        await flush(() => window.dispatchEvent(new Event("online")));
        expect(state().tooltips).toBe(false);
        // The waiting retry is dropped with it.
        await wait(ACCOUNT_SETTINGS_LOAD_MAX_RETRY_MS);
        expect(gets()).toBe(before + 2);
    });

    it("saves only what changed on the way out when the account was never read", async () => {
        const server = flakyAccount({ tooltips: true, rfdVim: true }, 503);
        vi.useFakeTimers();
        await run(useAccountFlowSettingsSync);
        await flush(() => window.dispatchEvent(new Event("pagehide")));
        expect(puts()).toHaveLength(0);
        await flush(() => state().setTooltips(false));
        await flush(() => window.dispatchEvent(new Event("pagehide")));
        await mounted!.unmount();
        mounted = undefined;
        expect(puts()).toHaveLength(1);
        expect((puts()[0][1] as RequestInit).keepalive).toBe(true);
        expect(server.saved).toEqual({ tooltips: false, rfdVim: true });
        await wait(ACCOUNT_SETTINGS_LOAD_MAX_RETRY_MS);
        expect(gets()).toBe(1);
    });

    it("keeps a value put back after it was sent on hiding the page", async () => {
        const server = flakyAccount({ tooltips: true, rfdVim: true }, 503);
        vi.useFakeTimers();
        await run(useAccountFlowSettingsSync);
        await flush(() => state().setTooltips(false));
        await flush(() => window.dispatchEvent(new Event("pagehide")));
        await flush(() => state().setTooltips(true));
        server.down = false;
        await wait(ACCOUNT_SETTINGS_LOAD_RETRY_MS);
        expect(state().tooltips).toBe(true);
        expect(server.saved.tooltips).toBe(true);
    });

    it("doesn't ask again, or save anything, when signed out", async () => {
        fetchMock.mockResolvedValue(json({}, false));
        vi.useFakeTimers();
        await run(useAccountFlowSettingsSync);
        await flush(() => state().setTooltips(false));
        await wait(ACCOUNT_SETTINGS_LOAD_MAX_RETRY_MS);
        await flush(() => window.dispatchEvent(new Event("online")));
        await flush(() => window.dispatchEvent(new Event("pagehide")));
        await mounted!.unmount();
        mounted = undefined;
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    const PENDING_KEY = "ebb-account-settings-pending";
    const leave = async () => {
        await mounted!.unmount();
        mounted = undefined;
        await flush();
    };
    /** Closes the page: the next visit starts from what this browser stored, without the old one's memory. */
    const visitAgain = async () => {
        if (mounted) await leave();
        await run(useAccountFlowSettingsSync);
        await flush();
    };

    it("keeps a change whose last save failed, and sends it on the next visit", async () => {
        const server = account({ tooltips: true, rfdVim: true });
        await run(useAccountFlowSettingsSync);
        await flush();
        server.status = 503;
        await flush(() => state().setTooltips(false));
        await leave();
        expect(server.saved.tooltips).toBe(true);

        server.status = 200;
        await visitAgain();
        expect(state().tooltips).toBe(false);
        expect(server.saved).toEqual({ tooltips: false, rfdVim: true });
        expect(localStorage.getItem(PENDING_KEY)).toBeNull();
    });

    it("lets a newer choice from another device stand over an unsent one", async () => {
        const server = account({ theme: "light", rfdVim: true });
        await run(useAccountFlowSettingsSync);
        await flush();
        server.status = 0;
        await flush(() => state().setTheme("dark"));
        await leave();

        server.status = 200;
        server.saved.theme = "system";
        const before = puts().length;
        await visitAgain();
        expect(state().theme).toBe("system");
        expect(puts()).toHaveLength(before);
        expect(localStorage.getItem(PENDING_KEY)).toBeNull();
    });

    it("keeps a change when the editor is reopened before its save has landed", async () => {
        let land!: () => void;
        fetchMock.mockImplementation((_url: string, init?: RequestInit) =>
            init?.method === "PUT"
                ? new Promise<Response>((r) => (land = () => r(json({}))))
                : Promise.resolve(json({ flowEditorSettings: { tooltips: true } })),
        );
        await run(useAccountFlowSettingsSync);
        await flush();
        await flush(() => state().setTooltips(false));
        await visitAgain();
        expect(state().tooltips).toBe(false);
        await flush(() => land());
        expect(localStorage.getItem(PENDING_KEY)).toBeNull();
    });

    it("keeps a change confirmed while an older answer to the next visit is on its way", async () => {
        const answers: (() => void)[] = [];
        let slow = false;
        fetchMock.mockImplementation((_url: string, init?: RequestInit) => {
            const answer = json({ flowEditorSettings: { tooltips: true } });
            if (init?.method !== "PUT" && !slow) return Promise.resolve(answer);
            return new Promise<Response>((r) => answers.push(() => r(answer)));
        });
        await run(useAccountFlowSettingsSync);
        await flush();
        await flush(() => state().setTooltips(false));
        slow = true;
        await visitAgain();
        // The save is confirmed first, then the read that was answered before it.
        await flush(() => answers[0]!());
        await flush(() => answers[1]!());
        expect(state().tooltips).toBe(false);
    });

    it("doesn't send one account's unsent change to another, and still sends it to its own", async () => {
        const saved: Record<string, Record<string, unknown>> = { "user-a": { tooltips: true }, "user-b": { tooltips: true } };
        let who = "user-a";
        let down = true;
        fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
            if (init?.method !== "PUT") return json({ flowEditorSettings: { ...saved[who] } }, true, who);
            if (down) throw new Error("offline");
            Object.assign(saved[who]!, JSON.parse(init.body as string).flowEditorSettings);
            return json({});
        });
        await run(useAccountFlowSettingsSync);
        await flush();
        await flush(() => state().setTooltips(false));
        await leave();

        down = false;
        who = "user-b";
        await visitAgain();
        expect(state().tooltips).toBe(true);
        expect(saved["user-b"]).toEqual({ tooltips: true });

        who = "user-a";
        await visitAgain();
        expect(state().tooltips).toBe(false);
        expect(saved["user-a"]).toEqual({ tooltips: false });
    });

    it("keeps a change made while the account was never read", async () => {
        const server = flakyAccount({ tooltips: true, rfdVim: true }, 503);
        const reach = fetchMock.getMockImplementation()!;
        fetchMock.mockRejectedValue(new Error("offline"));
        await run(useAccountFlowSettingsSync);
        await flush(() => state().setTooltips(false));
        await leave();

        server.down = false;
        fetchMock.mockImplementation(reach);
        await visitAgain();
        expect(state().tooltips).toBe(false);
        expect(server.saved.tooltips).toBe(false);
    });

    it("forgets a change the server refused (400)", async () => {
        const server = account({ rfdVim: true, tooltips: true });
        await run(useAccountFlowSettingsSync);
        await flush();
        server.status = 400;
        await flush(() => state().setTooltips(false));
        await leave();
        expect(localStorage.getItem(PENDING_KEY)).toBeNull();
    });

    it("ignores a response that arrives after unmount", async () => {
        let resolve!: (r: Response) => void;
        fetchMock.mockReturnValue(new Promise<Response>((r) => (resolve = r)));
        await run(useAccountFlowSettingsSync);
        await mounted!.unmount();
        mounted = undefined;
        await flush(() => resolve(json({ flowEditorSettings: { tooltips: false } })));
        expect(state().tooltips).toBe(true);
    });
});

describe("flow-editor-settings-sync-client", () => {
    afterEach(() => vi.unstubAllGlobals());
    const res = (status: number, body?: unknown, jsonFails = false) =>
        ({
            ok: status >= 200 && status < 300,
            status,
            json: jsonFails ? async () => Promise.reject(new Error("bad json")) : async () => body,
        }) as unknown as Response;

    it("reads settings, null when signed out, and settings:null when none are synced", async () => {
        const f = vi.fn();
        vi.stubGlobal("fetch", f);
        f.mockResolvedValueOnce(res(200, { flowEditorSettings: { theme: "dark" } }));
        expect(await fetchFlowEditorSettings()).toEqual({ settings: { theme: "dark" } });
        expect(f).toHaveBeenCalledWith("/api/settings");
        f.mockResolvedValueOnce(res(401));
        expect(await fetchFlowEditorSettings()).toBeNull();
        f.mockResolvedValueOnce(res(200, {}));
        expect(await fetchFlowEditorSettings("/x")).toEqual({ settings: null });
        expect(f).toHaveBeenLastCalledWith("/x");
    });

    it("surfaces the server's error message, or a fallback when the body is unreadable", async () => {
        const f = vi.fn();
        vi.stubGlobal("fetch", f);
        f.mockResolvedValueOnce(res(500, { error: "db down" }));
        await expect(fetchFlowEditorSettings()).rejects.toThrow("db down");
        f.mockResolvedValueOnce(res(500, {}));
        await expect(fetchFlowEditorSettings()).rejects.toThrow("Failed to load account settings.");
        f.mockResolvedValueOnce(res(500, undefined, true));
        await expect(fetchFlowEditorSettings()).rejects.toThrow("Failed to load account settings.");
    });

    it("PUTs the settings as JSON and rejects on failure", async () => {
        const f = vi.fn();
        vi.stubGlobal("fetch", f);
        f.mockResolvedValueOnce(res(200, {}));
        await saveFlowEditorSettings({ theme: "dark" } as never);
        const [url, init] = f.mock.calls[0] as [string, RequestInit];
        expect(url).toBe("/api/settings");
        expect(init.method).toBe("PUT");
        expect(JSON.parse(init.body as string)).toEqual({ flowEditorSettings: { theme: "dark" } });

        f.mockResolvedValueOnce(res(400, { error: "invalid" }));
        await expect(saveFlowEditorSettings(null)).rejects.toThrow("invalid");
        f.mockResolvedValueOnce(res(500, undefined, true));
        await expect(saveFlowEditorSettings(null)).rejects.toThrow("Failed to save account settings.");
    });
});
