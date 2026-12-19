// @vitest-environment jsdom
/**
 * `QuitGuard` — answers the shell's `app:flush` request: save the open flow,
 * hang up the collab session, then report whether the exit may proceed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const desk = vi.hoisted(() => ({ on: true }));
vi.mock("../src/lib/update/adapter", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    isDesktop: () => desk.on,
}));

const ev = vi.hoisted(() => ({
    handler: null as null | (() => void),
    stop: vi.fn(),
    defer: false,
    release: null as null | (() => void),
}));
vi.mock("../src/lib/windowEvents", () => ({
    listenHere: vi.fn((_name: string, handler: () => void) => {
        ev.handler = handler;
        if (ev.defer) return new Promise<() => void>((r) => (ev.release = () => r(ev.stop)));
        return Promise.resolve(ev.stop);
    }),
}));

const core = vi.hoisted(() => ({ invoke: vi.fn(async (_c: string, _a?: unknown) => undefined as unknown) }));
vi.mock("@tauri-apps/api/core", () => core);

const files = vi.hoisted(() => ({ saveOpenFlow: vi.fn(async () => true) }));
vi.mock("../src/lib/commands/fileCommands", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...files,
}));

const rt = vi.hoisted(() => ({ shutdownCollab: vi.fn(async () => {}) }));
vi.mock("../src/lib/collab/runtime", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...rt,
}));

const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import QuitGuard from "../src/components/desktop/QuitGuard";

import { flush, mount, type Mounted } from "./helpers/mount";

let mounted: Mounted | undefined;

beforeEach(() => {
    vi.clearAllMocks();
    desk.on = true;
    ev.handler = null;
    ev.defer = false;
    files.saveOpenFlow.mockResolvedValue(true);
});

afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
});

async function flushRequest() {
    await flush(() => ev.handler!());
    await flush();
}

describe("QuitGuard", () => {
    it("renders nothing and listens for flush requests on desktop", async () => {
        mounted = await mount(<QuitGuard />);
        await flush();
        expect(mounted.container.innerHTML).toBe("");
        expect(ev.handler).not.toBeNull();
    });

    it("does not listen off desktop", async () => {
        desk.on = false;
        mounted = await mount(<QuitGuard />);
        await flush();
        expect(ev.handler).toBeNull();
    });

    it("saves, hangs up the session, then lets the quit finish", async () => {
        mounted = await mount(<QuitGuard />);
        await flush();
        await flushRequest();
        expect(files.saveOpenFlow).toHaveBeenCalledTimes(1);
        expect(rt.shutdownCollab).toHaveBeenCalledTimes(1);
        expect(core.invoke).toHaveBeenCalledWith("finish_quit", { saved: true });
        expect(toast.error).not.toHaveBeenCalled();
        expect(files.saveOpenFlow.mock.invocationCallOrder[0]).toBeLessThan(rt.shutdownCollab.mock.invocationCallOrder[0]);
        expect(rt.shutdownCollab.mock.invocationCallOrder[0]).toBeLessThan(core.invoke.mock.invocationCallOrder[0]);
    });

    it("reports saved:false and warns when the flow could not be written", async () => {
        files.saveOpenFlow.mockResolvedValue(false);
        mounted = await mount(<QuitGuard />);
        await flush();
        await flushRequest();
        expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("could not be saved"));
        expect(core.invoke).toHaveBeenCalledWith("finish_quit", { saved: false });
    });

    it("treats a throwing save as unsaved", async () => {
        files.saveOpenFlow.mockRejectedValue(new Error("disk"));
        mounted = await mount(<QuitGuard />);
        await flush();
        await flushRequest();
        expect(core.invoke).toHaveBeenCalledWith("finish_quit", { saved: false });
    });

    it("still reports a saved flow when the collab hang-up fails", async () => {
        rt.shutdownCollab.mockRejectedValue(new Error("link stuck"));
        mounted = await mount(<QuitGuard />);
        await flush();
        await flushRequest();
        expect(core.invoke).toHaveBeenCalledWith("finish_quit", { saved: true });
    });

    it("stops listening on unmount, immediately when it unmounts before registering", async () => {
        mounted = await mount(<QuitGuard />);
        await flush();
        await mounted.unmount();
        mounted = undefined;
        expect(ev.stop).toHaveBeenCalledTimes(1);

        ev.defer = true;
        mounted = await mount(<QuitGuard />);
        await flush();
        await mounted.unmount();
        mounted = undefined;
        await flush(() => ev.release!());
        expect(ev.stop).toHaveBeenCalledTimes(2);
    });
});
