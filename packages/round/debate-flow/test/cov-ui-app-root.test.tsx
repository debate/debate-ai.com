// @vitest-environment jsdom
/**
 * `AppRoot` — boots the editor for a flow path: loading frame, reading the
 * file, missing/unreadable flows, Save As re-keying, collab resume, and
 * cleanup on leave.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const auto = vi.hoisted(() => ({ prime: vi.fn(), detach: vi.fn(), attach: vi.fn() }));
const sess = vi.hoisted(() => ({
    readFlowAt: vi.fn(),
    noteOpened: vi.fn(async () => {}),
}));
vi.mock("../src/lib/persistence/flowSession", () => ({
    attachFlowAutosave: auto.attach,
    readFlowAt: sess.readFlowAt,
    noteOpened: sess.noteOpened,
}));

const nav = vi.hoisted(() => ({ navigateToFlow: vi.fn(), navigateToStart: vi.fn() }));
vi.mock("../src/lib/commands/flowNav", () => nav);

const win = vi.hoisted(() => ({ reportOpenPath: vi.fn(async () => {}) }));
vi.mock("../src/lib/commands/windowCommands", () => win);

const collab = vi.hoisted(() => ({
    live: vi.fn(() => false),
    recover: vi.fn(async () => {}),
    resume: vi.fn(async () => {}),
}));
vi.mock("../src/lib/collab/enabled", () => ({ collabLive: collab.live }));
vi.mock("../src/lib/collab/persist", () => ({ recoverReplica: collab.recover }));
vi.mock("../src/lib/collab/runtime", () => ({ resumeSession: collab.resume }));

const look = vi.hoisted(() => ({ font: vi.fn(), colors: vi.fn() }));
vi.mock("../src/lib/fonts/applyFlowFont", () => ({ applyFlowFont: look.font }));
vi.mock("../src/lib/theme/applySideColors", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    applySideColors: look.colors,
}));

const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

vi.mock("../src/components/flow/Workspace", () => ({ default: () => <div data-testid="workspace" /> }));
vi.mock("../src/components/flow/EditorLoadingSkeleton", () => ({
    EditorLoadingSkeleton: () => <div data-testid="skeleton" />,
}));

import AppRoot from "../src/components/flow/AppRoot";
import { makeFlowRound } from "../src/lib/model/flow";
import { useFlowStore } from "../src/lib/store/useFlowStore";
import { useSaveStatus } from "../src/lib/store/useSaveStatus";

import { flush, mount, type Mounted } from "./helpers/mount";

let mounted: Mounted | undefined;
const $ = (id: string) => document.querySelector(`[data-testid="${id}"]`);

beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    auto.attach.mockReturnValue({ prime: auto.prime, detach: auto.detach });
    collab.live.mockReturnValue(false);
    useFlowStore.setState(useFlowStore.getInitialState(), true);
    useSaveStatus.getState().reset();
});

afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = "";
});

describe("AppRoot", () => {
    it("loads the flow at the path, primes autosave and shows the workspace", async () => {
        const round = makeFlowRound({});
        sess.readFlowAt.mockResolvedValue(round);
        mounted = await mount(<AppRoot path="/flows/a.ebb" />);
        expect($("workspace")).not.toBeNull();
        expect(useFlowStore.getState().docPath).toBe("/flows/a.ebb");
        expect(useFlowStore.getState().round?.id).toBe(round.id);
        expect(auto.prime).toHaveBeenCalledTimes(1);
        expect(sess.noteOpened).toHaveBeenCalledWith("/flows/a.ebb");
        expect(win.reportOpenPath).toHaveBeenCalledWith("/flows/a.ebb");
        expect(nav.navigateToFlow).not.toHaveBeenCalled();
        expect(collab.recover).toHaveBeenCalledTimes(1);
        expect(collab.resume).not.toHaveBeenCalled();
    });

    it("shows the skeleton until the read resolves", async () => {
        let resolve!: (r: unknown) => void;
        sess.readFlowAt.mockReturnValue(new Promise((r) => (resolve = r)));
        mounted = await mount(<AppRoot path="/flows/a.ebb" />);
        expect($("skeleton")).not.toBeNull();
        expect($("workspace")).toBeNull();
        await flush(() => resolve(makeFlowRound({})));
        expect($("workspace")).not.toBeNull();
    });

    it("resumes the collab session only when sharing is live", async () => {
        collab.live.mockReturnValue(true);
        const round = makeFlowRound({});
        sess.readFlowAt.mockResolvedValue(round);
        mounted = await mount(<AppRoot path="/flows/a.ebb" />);
        expect(collab.resume).toHaveBeenCalledWith(round);
    });

    it("reports a collab recovery failure without taking the open down", async () => {
        collab.recover.mockRejectedValueOnce(new Error("no partners"));
        sess.readFlowAt.mockResolvedValue(makeFlowRound({}));
        mounted = await mount(<AppRoot path="/flows/a.ebb" />);
        expect(toast.error).toHaveBeenCalledWith("no partners");
        expect($("workspace")).not.toBeNull();
        expect(nav.navigateToStart).not.toHaveBeenCalled();
    });

    it("drops the one-shot new marker once a created flow has loaded", async () => {
        sess.readFlowAt.mockResolvedValue(makeFlowRound({}));
        mounted = await mount(<AppRoot path="/flows/new.ebb" isNew />);
        expect(nav.navigateToFlow).toHaveBeenCalledWith("/flows/new.ebb");
    });

    it("goes back to the start screen when the file no longer exists", async () => {
        sess.readFlowAt.mockResolvedValue(null);
        mounted = await mount(<AppRoot path="/flows/gone.ebb" />);
        expect(toast.error).toHaveBeenCalledWith("gone.ebb no longer exists");
        expect(nav.navigateToStart).toHaveBeenCalledTimes(1);
        expect(useFlowStore.getState().round).toBeNull();
        expect($("workspace")).toBeNull();
    });

    it("reports an unreadable flow and returns to the start screen", async () => {
        sess.readFlowAt.mockRejectedValue(new Error("Invalid flow file"));
        mounted = await mount(<AppRoot path="/flows/bad.ebb" />);
        expect(toast.error).toHaveBeenCalledWith("Invalid flow file");
        expect(nav.navigateToStart).toHaveBeenCalledTimes(1);
    });

    it("navigates to start immediately when there is no path", async () => {
        mounted = await mount(<AppRoot path={null} />);
        expect(nav.navigateToStart).toHaveBeenCalledTimes(1);
        expect(sess.readFlowAt).not.toHaveBeenCalled();
        expect($("skeleton")).not.toBeNull();
    });

    it("does not reload a flow the store is already editing (Save As)", async () => {
        const round = makeFlowRound({});
        useFlowStore.getState().loadRound(round, { docPath: "/flows/saved-as.ebb" });
        mounted = await mount(<AppRoot path="/flows/saved-as.ebb" />);
        expect(sess.readFlowAt).not.toHaveBeenCalled();
        expect(auto.prime).toHaveBeenCalledTimes(1);
        expect(win.reportOpenPath).toHaveBeenCalledWith("/flows/saved-as.ebb");
        expect($("workspace")).not.toBeNull();
    });

    it("detaches autosave, resets save status and clears the open path on unmount", async () => {
        sess.readFlowAt.mockResolvedValue(makeFlowRound({}));
        mounted = await mount(<AppRoot path="/flows/a.ebb" />);
        useSaveStatus.getState().report("saved");
        await mounted.unmount();
        mounted = undefined;
        expect(auto.detach).toHaveBeenCalledTimes(1);
        expect(win.reportOpenPath).toHaveBeenLastCalledWith(null);
        expect(useSaveStatus.getState().state).toBe("idle");
    });

    it("ignores a read that resolves after the host moved on", async () => {
        let resolve!: (r: unknown) => void;
        sess.readFlowAt.mockReturnValue(new Promise((r) => (resolve = r)));
        mounted = await mount(<AppRoot path="/flows/slow.ebb" />);
        await mounted.unmount();
        mounted = undefined;
        await flush(() => resolve(makeFlowRound({})));
        expect(useFlowStore.getState().round).toBeNull();
        expect(auto.prime).not.toHaveBeenCalled();
    });

    it("applies the flow font and side colors from the store", async () => {
        sess.readFlowAt.mockResolvedValue(makeFlowRound({}));
        mounted = await mount(<AppRoot path="/flows/a.ebb" />);
        expect(look.font).toHaveBeenCalledWith(useFlowStore.getState().flowFont);
        await flush(() => useFlowStore.getState().setSideColor("aff", "#123456"));
        expect(look.colors).toHaveBeenLastCalledWith({ aff: "#123456", neg: null });
    });
});
