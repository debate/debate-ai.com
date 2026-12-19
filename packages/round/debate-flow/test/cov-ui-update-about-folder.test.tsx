// @vitest-environment jsdom
/**
 * The System/Updates settings pieces: `UpdateSettings`, `AboutSystemSettings`,
 * `FlowsFolderControl`, plus `UpdateChip` and `UpdateProvider`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const updateCtl = vi.hoisted(() => ({
    value: {
        state: { status: "idle" } as unknown,
        checkNow: vi.fn(async () => {}),
        installAndRestart: vi.fn(async () => {}),
    },
}));
vi.mock("../src/lib/update/useAutoUpdate", () => ({ useAutoUpdate: () => updateCtl.value }));

const adapter = vi.hoisted(() => ({
    getCurrentVersion: vi.fn(async () => "1.2.3"),
    getSystemInfo: vi.fn(async (): Promise<[string, string] | null> => ["macos", "aarch64"]),
}));
vi.mock("../src/lib/update/adapter", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...adapter,
}));

const about = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../src/lib/system/about", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getAboutSystem: about.get,
}));

const clip = vi.hoisted(() => ({ copyText: vi.fn(async () => true), selectNode: vi.fn() }));
vi.mock("../src/lib/clipboard", () => clip);

const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const fsCtl = vi.hoisted(() => ({
    fs: {
        locations: vi.fn(async () => ({ flowsDir: "/home/me/flows", home: "/home/me" })),
        pickDirectory: vi.fn(async (): Promise<string | null> => "/home/me/rounds"),
    },
    fail: false,
}));
vi.mock("../src/lib/persistence/flowFs", () => ({
    getFlowFs: async () => {
        if (fsCtl.fail) throw new Error("no fs");
        return fsCtl.fs;
    },
}));

import AboutSystemSettings from "../src/components/settings/AboutSystemSettings";
import FlowsFolderControl from "../src/components/settings/FlowsFolderControl";
import UpdateSettings from "../src/components/settings/UpdateSettings";
import UpdateChip from "../src/components/update/UpdateChip";
import { UpdateProvider, useUpdate } from "../src/components/update/UpdateProvider";
import { fromSystemInfo, fromUserAgent } from "../src/lib/system/about";
import { useFlowStore } from "../src/lib/store/useFlowStore";

import { click, flush, mount, type Mounted } from "./helpers/mount";

const WithUpdate = ({ children }: { children: React.ReactNode }) => <UpdateProvider>{children}</UpdateProvider>;

let mounted: Mounted | undefined;
const show = async (el: React.ReactElement) => {
    mounted = await mount(el);
    return mounted.container;
};
const must = <T extends Element = HTMLElement>(c: ParentNode, id: string): T => {
    const el = c.querySelector<T>(`[data-testid="${id}"]`);
    if (!el) throw new Error(`missing ${id}`);
    return el;
};
const q = (c: ParentNode, id: string) => c.querySelector(`[data-testid="${id}"]`);

beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    useFlowStore.setState(useFlowStore.getInitialState(), true);
    updateCtl.value.state = { status: "idle" };
    fsCtl.fail = false;
});

afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = "";
    vi.useRealTimers();
});

describe("UpdateSettings", () => {
    it("shows installed version and a friendly platform name", async () => {
        const c = await show(<WithUpdate><UpdateSettings /></WithUpdate>);
        const info = must(c, "install-info");
        expect(info.textContent).toContain("1.2.3");
        expect(info.textContent).toMatch(/macOS|Mac/i);
        expect(info.textContent).toMatch(/arm64|ARM/i);
    });

    it("falls back to raw ids and Unknown for an unfamiliar or missing system", async () => {
        adapter.getSystemInfo.mockResolvedValueOnce(["plan9", "mips"]);
        let c = await show(<WithUpdate><UpdateSettings /></WithUpdate>);
        expect(must(c, "install-info").textContent).toContain("plan9 (mips)");
        await mounted?.unmount();

        adapter.getSystemInfo.mockResolvedValueOnce(null);
        c = await show(<WithUpdate><UpdateSettings /></WithUpdate>);
        expect(must(c, "install-info").textContent).toContain("Unknown");
    });

    it("toggles automatic checks through the store", async () => {
        const c = await show(<WithUpdate><UpdateSettings /></WithUpdate>);
        const before = useFlowStore.getState().updateConfig.autoCheckEnabled;
        await click(must(c, "toggle-autoCheck"));
        expect(useFlowStore.getState().updateConfig.autoCheckEnabled).toBe(!before);
    });

    it("runs a manual check, and disables the button while busy", async () => {
        const c = await show(<WithUpdate><UpdateSettings /></WithUpdate>);
        await click(must(c, "check-updates"));
        expect(updateCtl.value.checkNow).toHaveBeenCalledTimes(1);

        updateCtl.value.state = { status: "checking" };
        await mounted!.rerender(<WithUpdate><UpdateSettings /></WithUpdate>);
        expect(must<HTMLButtonElement>(c, "check-updates").disabled).toBe(true);
        expect(must(c, "check-updates").textContent).toBe("Checking…");

        updateCtl.value.state = { status: "downloading" };
        await mounted!.rerender(<WithUpdate><UpdateSettings /></WithUpdate>);
        expect(must(c, "check-updates").textContent).toBe("Downloading…");
    });

    it("keeps the install button inert until an update is ready", async () => {
        const c = await show(<WithUpdate><UpdateSettings /></WithUpdate>);
        const btn = must<HTMLButtonElement>(c, "install-update");
        expect(btn.getAttribute("aria-disabled")).toBe("true");
        await click(btn);
        expect(updateCtl.value.installAndRestart).not.toHaveBeenCalled();
    });

    it("installs and restarts when ready", async () => {
        updateCtl.value.state = { status: "ready", manifest: { version: "2.0.0" } };
        const c = await show(<WithUpdate><UpdateSettings /></WithUpdate>);
        const btn = must<HTMLButtonElement>(c, "install-update");
        expect(btn.getAttribute("aria-disabled")).toBe("false");
        await click(btn);
        expect(updateCtl.value.installAndRestart).toHaveBeenCalledTimes(1);
    });
});

describe("AboutSystemSettings", () => {
    const sample = () =>
        fromSystemInfo(
            {
                os: "linux",
                arch: "x86_64",
                kernel: "6.1.0",
                distro: "debian",
                packaging: "deb",
                session: "wayland",
                desktop: "GNOME",
                appVersion: "1.2.3",
            } as never,
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)",
        );

    it("shows a loading note, then the rows and the plaintext report", async () => {
        let resolve!: (v: unknown) => void;
        about.get.mockReturnValueOnce(new Promise((r) => (resolve = r)));
        const c = await show(<AboutSystemSettings />);
        expect(q(c, "about-system-loading")).not.toBeNull();
        await flush(() => resolve(sample()));
        expect(q(c, "about-system-loading")).toBeNull();
        expect(must(c, "about-system").textContent).toContain("Kernel");
        expect(must(c, "system-report").textContent).toContain("User agent");
        expect(must(c, "system-report").textContent).toContain("6.1.0");
    });

    it("copies the report and reverts the confirmation after a moment", async () => {
        about.get.mockResolvedValue(fromUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"));
        const c = await show(<AboutSystemSettings />);
        vi.useFakeTimers();
        await click(must(c, "copy-system-report"));
        expect(clip.copyText).toHaveBeenCalledWith(must(c, "system-report").textContent);
        expect(must(c, "copy-system-report").textContent).toBe("Copied");
        await flush(() => vi.advanceTimersByTime(1700));
        expect(must(c, "copy-system-report").textContent).toBe("Copy");
    });

    it("selects the report text when the clipboard refuses", async () => {
        about.get.mockResolvedValue(fromUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"));
        clip.copyText.mockResolvedValueOnce(false);
        const c = await show(<AboutSystemSettings />);
        await click(must(c, "copy-system-report"));
        expect(clip.selectNode).toHaveBeenCalledWith(must(c, "system-report"));
        expect(must(c, "copy-system-report").textContent).toBe("Copy");
    });
});

describe("FlowsFolderControl", () => {
    it("shows the platform default with the home directory abbreviated", async () => {
        const c = await show(<FlowsFolderControl />);
        expect(must(c, "flows-folder-path").textContent).toBe("~/flows");
        expect(q(c, "flows-folder-reset")).toBeNull();
    });

    it("sets a picked folder, and Reset clears the override", async () => {
        const c = await show(<FlowsFolderControl />);
        await click(must(c, "flows-folder-choose"));
        expect(useFlowStore.getState().flowsDir).toBe("/home/me/rounds");
        expect(must(c, "flows-folder-path").textContent).toBe("~/rounds");
        await click(must(c, "flows-folder-reset"));
        expect(useFlowStore.getState().flowsDir).toBeNull();
        expect(must(c, "flows-folder-path").textContent).toBe("~/flows");
    });

    it("leaves the folder alone when the picker is cancelled", async () => {
        fsCtl.fs.pickDirectory.mockResolvedValueOnce(null);
        const c = await show(<FlowsFolderControl />);
        await click(must(c, "flows-folder-choose"));
        expect(useFlowStore.getState().flowsDir).toBeNull();
        expect(toast.error).not.toHaveBeenCalled();
    });

    it("reports a picker failure as a toast", async () => {
        fsCtl.fs.pickDirectory.mockRejectedValueOnce(new Error("denied"));
        const c = await show(<FlowsFolderControl />);
        await click(must(c, "flows-folder-choose"));
        expect(toast.error).toHaveBeenCalledWith("denied");
    });
});

describe("UpdateChip and UpdateProvider", () => {
    it("renders nothing until an update is downloaded", async () => {
        const c = await show(<WithUpdate><UpdateChip /></WithUpdate>);
        expect(q(c, "update-chip")).toBeNull();
    });

    it("offers the downloaded version and installs on click", async () => {
        updateCtl.value.state = { status: "ready", manifest: { version: "2.0.0" } };
        const c = await show(<WithUpdate><UpdateChip /></WithUpdate>);
        const chip = must(c, "update-chip");
        expect(chip.textContent).toContain("Update 2.0.0");
        await click(chip);
        expect(updateCtl.value.installAndRestart).toHaveBeenCalledTimes(1);
    });

    it("shares one update lifecycle with descendants and refuses use outside the provider", async () => {
        function Probe() {
            return <span data-testid="probe">{useUpdate().state.status}</span>;
        }
        const c = await show(
            <UpdateProvider>
                <Probe />
            </UpdateProvider>,
        );
        expect(must(c, "probe").textContent).toBe("idle");
        await mounted?.unmount();
        mounted = undefined;

        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        await expect(show(<Probe />)).rejects.toThrow(/UpdateProvider/);
        spy.mockRestore();
    });
});
