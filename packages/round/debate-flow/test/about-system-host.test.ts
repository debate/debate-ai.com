/**
 * `getAboutSystem` picks between three sources: the native `system_info`
 * answer, a desktop shell too old to have that command (version only), and the
 * user-agent reconstruction on the web.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { SystemInfo } from "../src/lib/system/types";

const adapter = vi.hoisted(() => ({
    invokeSystemInfo: vi.fn<() => Promise<SystemInfo | null>>(),
    isDesktop: vi.fn<() => boolean>(),
    getCurrentVersion: vi.fn<() => Promise<string>>(),
}));

vi.mock("../src/lib/update/adapter", () => adapter);

import { getAboutSystem } from "../src/lib/system/about";

const FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0";

const INFO: SystemInfo = {
    os: "linux",
    osName: "Ubuntu 24.04.1 LTS",
    osVersion: "24.04",
    arch: "x86_64",
    family: "unix",
    kernel: "6.8.0-45-generic",
    distroId: "ubuntu",
    distroLike: ["debian"],
    packaging: "deb",
    session: "wayland",
    desktop: "GNOME",
    appVersion: "1.0.0",
};

beforeEach(() => {
    vi.stubGlobal("navigator", { userAgent: FIREFOX });
    adapter.invokeSystemInfo.mockReset().mockResolvedValue(null);
    adapter.isDesktop.mockReset().mockReturnValue(false);
    adapter.getCurrentVersion.mockReset().mockResolvedValue("0.0.0");
});

afterEach(() => vi.unstubAllGlobals());

describe("getAboutSystem", () => {
    it("describes the host from the native answer when there is one", async () => {
        adapter.invokeSystemInfo.mockResolvedValue(INFO);
        const about = await getAboutSystem();
        expect(about).toMatchObject({
            runtime: "desktop",
            osLabel: "Ubuntu 24.04.1 LTS",
            kernel: "6.8.0-45-generic",
            session: "wayland",
            appVersion: "1.0.0",
            userAgent: FIREFOX,
        });
        expect(adapter.getCurrentVersion).not.toHaveBeenCalled();
    });

    it("reconstructs the host from the user agent on the web", async () => {
        const about = await getAboutSystem();
        expect(about).toMatchObject({
            runtime: "web",
            os: "linux",
            osLabel: "Linux",
            appVersion: null,
            engine: "Gecko (Firefox 132.0)",
        });
        expect(adapter.getCurrentVersion).not.toHaveBeenCalled();
    });

    it("keeps the user-agent reading but claims desktop and its version on a shell without system_info", async () => {
        adapter.isDesktop.mockReturnValue(true);
        adapter.getCurrentVersion.mockResolvedValue(" 0.9.2 ");
        const about = await getAboutSystem();
        expect(about).toMatchObject({ runtime: "desktop", os: "linux", osLabel: "Linux", appVersion: "0.9.2" });
    });

    it("shows no version for an old shell that cannot report one", async () => {
        adapter.isDesktop.mockReturnValue(true);
        adapter.getCurrentVersion.mockResolvedValue("   ");
        expect((await getAboutSystem()).appVersion).toBeNull();
    });

    it("reads an empty user agent when there is no navigator", async () => {
        vi.stubGlobal("navigator", undefined);
        const about = await getAboutSystem();
        expect(about.userAgent).toBe("");
        expect(about.osLabel).toBe("Unknown");
    });
});
