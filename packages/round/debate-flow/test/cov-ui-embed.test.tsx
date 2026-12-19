// @vitest-environment jsdom
/**
 * `EbbFlowEmbed` (host mounting, pending tool actions, navigation, key/theme
 * scope) and `QuitGuard` (flush-on-quit handshake with the shell).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const nav = vi.hoisted(() => ({
    navigator: null as null | { openPath: (p: string, o?: { isNew?: boolean }) => void; toStart: () => void },
    navigateToFlow: vi.fn(),
}));
vi.mock("../src/lib/commands/flowNav", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    navigateToFlow: nav.navigateToFlow,
}));

const cmd = vi.hoisted(() => ({ executeCommand: vi.fn() }));
vi.mock("../src/lib/commands/commands", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    executeCommand: cmd.executeCommand,
}));

const files = vi.hoisted(() => ({ openFlowFromPicker: vi.fn(async () => {}), saveOpenFlow: vi.fn(async () => true) }));
vi.mock("../src/lib/commands/fileCommands", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...files,
}));

const stub = vi.hoisted(() => (name: string) => () => <i data-testid={name} />);
vi.mock("../src/components/flow/AppRoot", () => ({
    default: ({ path, isNew }: { path: string; isNew: boolean }) => (
        <i data-testid="app-root" data-path={path} data-new={String(isNew)} />
    ),
}));
vi.mock("../src/components/flow/ResumeFlow", () => ({ default: stub("resume-flow") }));
vi.mock("../src/components/providers/BridgeHost", () => ({ BridgeHost: stub("bridge-host") }));
vi.mock("../src/components/sync/AccountSettingsSync", () => ({ default: stub("account-sync") }));
vi.mock("../src/components/sync/ConfigFileSync", () => ({ default: stub("config-sync") }));
vi.mock("../src/components/sync/ThemeSync", () => ({ default: stub("theme-sync") }));
vi.mock("../src/components/collab/dialogs/ConsentDialog", () => ({ default: stub("consent") }));
vi.mock("../src/components/collab/dialogs/ContactPickerDialog", () => ({ default: stub("picker") }));
vi.mock("../src/components/collab/share/InviteWatch", () => ({ default: stub("invite-watch") }));
vi.mock("../src/components/collab/dialogs/JoinDialog", () => ({ default: stub("join") }));
vi.mock("../src/components/collab/dialogs/RejoinDialog", () => ({ default: stub("rejoin") }));
vi.mock("../src/components/collab/share/ShareSheet", () => ({ default: stub("share-sheet") }));
vi.mock("../src/components/desktop/DesktopMenu", () => ({ DesktopMenu: stub("desktop-menu") }));
vi.mock("../src/components/providers/NavigatorHost", () => ({
    default: ({ navigator }: { navigator: typeof nav.navigator }) => {
        nav.navigator = navigator;
        return <i data-testid="navigator-host" />;
    },
}));
vi.mock("../src/components/desktop/QuitGuard", () => ({ default: stub("quit-guard") }));
vi.mock("../src/components/start/MigrationDialog", () => ({ default: stub("migration") }));
vi.mock("../src/components/start/NewFlowDialog", () => ({ default: stub("new-flow") }));
vi.mock("../src/components/settings/SettingsPanel", () => ({ default: stub("settings-panel") }));
vi.mock("../src/components/update/UpdateChip", () => ({ default: stub("update-chip") }));
vi.mock("../src/components/update/UpdateProvider", () => ({
    UpdateProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { EbbFlowEmbed, type EbbFlowToolAction } from "../src/EbbFlowEmbed";
import { withinEbbKeyScope } from "../src/lib/keymap/scope";
import { useFlowStore } from "../src/lib/store/useFlowStore";
import { ebbThemeScopeEl } from "../src/lib/theme/themeScope";

import { flush, mount, type Mounted } from "./helpers/mount";

let mounted: Mounted | undefined;
const $ = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    nav.navigator = null;
    useFlowStore.setState(useFlowStore.getInitialState(), true);
});

afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = "";
});

describe("EbbFlowEmbed", () => {
    it("renders the resume screen with the provider tree and the host's className", async () => {
        mounted = await mount(<EbbFlowEmbed className="host-col" />);
        const root = mounted.container.firstElementChild as HTMLElement;
        expect(root.className).toContain("ebb-scope");
        expect(root.className).toContain("host-col");
        expect($("resume-flow")).not.toBeNull();
        expect($("app-root")).toBeNull();
        for (const id of ["settings-panel", "new-flow", "migration", "share-sheet", "update-chip", "quit-guard"]) {
            expect($(id)).not.toBeNull();
        }
    });

    it("scopes keys and theme to its root while mounted and releases them on unmount", async () => {
        mounted = await mount(<EbbFlowEmbed />);
        const root = mounted.container.firstElementChild as HTMLElement;
        expect(ebbThemeScopeEl()).toBe(root);
        expect(withinEbbKeyScope(root)).toBe(true);
        expect(withinEbbKeyScope(document.body)).toBe(false);
        await mounted.unmount();
        mounted = undefined;
        expect(ebbThemeScopeEl()).toBe(document.documentElement);
        expect(withinEbbKeyScope(document.body)).toBe(true);
    });

    it("navigates between the start screen and an open flow through the navigator", async () => {
        mounted = await mount(<EbbFlowEmbed />);
        await flush(() => nav.navigator!.openPath("/flows/a.ebb", { isNew: true }));
        expect($("app-root")!.dataset).toMatchObject({ path: "/flows/a.ebb", new: "true" });
        expect($("resume-flow")).toBeNull();
        await flush(() => nav.navigator!.openPath("/flows/b.ebb"));
        expect($("app-root")!.dataset).toMatchObject({ path: "/flows/b.ebb", new: "false" });
        await flush(() => nav.navigator!.toStart());
        expect($("resume-flow")).not.toBeNull();
    });

    describe("pending tool actions", () => {
        const cases: [EbbFlowToolAction, () => void][] = [
            [{ type: "new" }, () => expect(useFlowStore.getState().newFlowOpen).toBe(true)],
            [{ type: "settings" }, () => expect(useFlowStore.getState().settingsOpen).toBe(true)],
            [{ type: "open" }, () => expect(files.openFlowFromPicker).toHaveBeenCalledTimes(1)],
            [{ type: "open-path", path: "/flows/r.ebb" }, () => expect(nav.navigateToFlow).toHaveBeenCalledWith("/flows/r.ebb")],
            [{ type: "join" }, () => expect(cmd.executeCommand).toHaveBeenCalledWith("collab.join")],
        ];
        for (const [action, check] of cases) {
            it(`handles ${action.type} once and tells the host`, async () => {
                const handled = vi.fn();
                mounted = await mount(<EbbFlowEmbed pendingAction={action} onPendingActionHandled={handled} />);
                check();
                expect(handled).toHaveBeenCalledTimes(1);
            });
        }

        it("does nothing without a pending action", async () => {
            const handled = vi.fn();
            mounted = await mount(<EbbFlowEmbed pendingAction={null} onPendingActionHandled={handled} />);
            expect(handled).not.toHaveBeenCalled();
            expect(cmd.executeCommand).not.toHaveBeenCalled();
        });
    });
});
