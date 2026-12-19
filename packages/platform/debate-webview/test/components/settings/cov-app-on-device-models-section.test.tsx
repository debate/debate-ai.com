/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  kokoro: {
    supported: vi.fn(),
    status: vi.fn(),
    download: vi.fn(),
    remove: vi.fn(),
  },
  moonshine: {
    status: vi.fn(),
    download: vi.fn(),
    remove: vi.fn(),
  },
}));

vi.mock("@debate-ai/editor/kokoro", () => ({
  KOKORO_DOWNLOAD_BYTES: 90_000_000,
  kokoroInBrowserSupported: mocks.kokoro.supported,
  kokoroModelStatus: mocks.kokoro.status,
  downloadKokoro: mocks.kokoro.download,
  removeKokoroModel: mocks.kokoro.remove,
}));
vi.mock("@debate-ai/timer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/timer")>()),
  MOONSHINE_DOWNLOAD_BYTES: 40_000_000,
  moonshineModelStatus: mocks.moonshine.status,
  downloadMoonshineModel: mocks.moonshine.download,
  removeMoonshineModel: mocks.moonshine.remove,
}));

import { OnDeviceModelsSection } from "../../../src/components/settings/sections/OnDeviceModelsSection";
import { button, click, cleanup, flush, installDomShims, mount } from "../../helpers/dom";

const statusOf = (id: string) => document.querySelector(`[data-testid=model-status-${id}]`)!.textContent;
const rowOf = (id: string) => document.querySelector(`[data-testid=model-status-${id}]`)!.closest("li")!;

const originalCaches = (globalThis as { caches?: unknown }).caches;

beforeAll(() => installDomShims());
beforeEach(() => {
  mocks.kokoro.supported.mockReturnValue(true);
  mocks.kokoro.status.mockResolvedValue({ downloaded: false, bytes: 0 });
  mocks.kokoro.download.mockResolvedValue(undefined);
  mocks.kokoro.remove.mockResolvedValue(undefined);
  mocks.moonshine.status.mockResolvedValue({ downloaded: false, bytes: 0 });
  mocks.moonshine.download.mockResolvedValue(undefined);
  mocks.moonshine.remove.mockResolvedValue(undefined);
  (globalThis as { caches?: unknown }).caches = {};
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  (globalThis as { caches?: unknown }).caches = originalCaches;
});

async function render() {
  mount(<OnDeviceModelsSection />);
  await flush();
}

describe("OnDeviceModelsSection", () => {
  it("lists both models with their approximate size when not downloaded", async () => {
    await render();
    expect(statusOf("kokoro")).toBe("Not downloaded · about 90 MB");
    expect(statusOf("moonshine")).toBe("Not downloaded · about 40 MB");
    expect(button("Download", rowOf("kokoro")).disabled).toBe(false);
    expect(document.querySelector("section")!.getAttribute("aria-labelledby")).toBe("on-device-models-heading");
  });

  it("shows 'Checking…' with the button disabled until the status resolves", async () => {
    mocks.kokoro.status.mockReturnValue(new Promise(() => {}));
    mount(<OnDeviceModelsSection />);
    await flush(1);
    expect(statusOf("kokoro")).toBe("Checking…");
    expect(button("Download", rowOf("kokoro")).disabled).toBe(true);
  });

  it("reports downloaded size, falling back to the nominal size when the cache reports zero bytes", async () => {
    mocks.kokoro.status.mockResolvedValue({ downloaded: true, bytes: 87_400_000 });
    mocks.moonshine.status.mockResolvedValue({ downloaded: true, bytes: 0 });
    await render();
    expect(statusOf("kokoro")).toBe("Downloaded · 87 MB");
    expect(statusOf("moonshine")).toBe("Downloaded · 40 MB");
    expect(button("Remove", rowOf("kokoro"))).toBeTruthy();
  });

  it("treats a failing status check as not downloaded", async () => {
    mocks.moonshine.status.mockRejectedValue(new Error("cache blocked"));
    await render();
    expect(statusOf("moonshine")).toBe("Not downloaded · about 40 MB");
  });

  it("marks a model unsupported and cannot be downloaded when the browser lacks the support", async () => {
    mocks.kokoro.supported.mockReturnValue(false);
    await render();
    expect(statusOf("kokoro")).toBe("This browser can't run it");
    expect(button("Download", rowOf("kokoro")).disabled).toBe(true);
    expect(mocks.kokoro.status).not.toHaveBeenCalled();
  });

  it("marks Moonshine unsupported without Cache Storage", async () => {
    delete (globalThis as { caches?: unknown }).caches;
    await render();
    expect(statusOf("moonshine")).toBe("This browser can't run it");
  });

  it("downloads with live progress, then re-reads the status", async () => {
    let report!: (fraction: number) => void;
    let finish!: () => void;
    mocks.kokoro.download.mockImplementation((onProgress: (f: number) => void) => {
      report = onProgress;
      return new Promise<void>((resolve) => (finish = resolve));
    });
    await render();
    click(button("Download", rowOf("kokoro")));
    await flush(1);
    expect(statusOf("kokoro")).toBe("Downloading… 0%");
    expect(button("Download", rowOf("kokoro")).disabled).toBe(true);
    const { act } = await import("react");
    act(() => report(0.426));
    expect(statusOf("kokoro")).toBe("Downloading… 43%");
    expect(rowOf("kokoro").querySelector<HTMLElement>("[aria-hidden=true] > div")!.style.width).toBe("42.6%");
    mocks.kokoro.status.mockResolvedValue({ downloaded: true, bytes: 90_000_000 });
    finish();
    await flush();
    expect(statusOf("kokoro")).toBe("Downloaded · 90 MB");
  });

  it("downloads Moonshine through its own installer", async () => {
    await render();
    click(button("Download", rowOf("moonshine")));
    await flush();
    expect(mocks.moonshine.download).toHaveBeenCalledTimes(1);
    expect(mocks.kokoro.download).not.toHaveBeenCalled();
  });

  it("shows a failure with Retry, and retries", async () => {
    mocks.kokoro.download.mockRejectedValueOnce(new Error("Network down"));
    await render();
    click(button("Download", rowOf("kokoro")));
    await flush();
    expect(statusOf("kokoro")).toBe("Download failed: Network down");
    click(button("Retry", rowOf("kokoro")));
    await flush();
    expect(mocks.kokoro.download).toHaveBeenCalledTimes(2);
  });

  it("stringifies a non-Error failure", async () => {
    mocks.kokoro.download.mockRejectedValueOnce("quota exceeded");
    await render();
    click(button("Download", rowOf("kokoro")));
    await flush();
    expect(statusOf("kokoro")).toBe("Download failed: quota exceeded");
  });

  it("removes a downloaded model and goes back to not-downloaded", async () => {
    mocks.kokoro.status.mockResolvedValue({ downloaded: true, bytes: 90_000_000 });
    await render();
    mocks.kokoro.status.mockResolvedValue({ downloaded: false, bytes: 0 });
    click(button("Remove", rowOf("kokoro")));
    await flush();
    expect(mocks.kokoro.remove).toHaveBeenCalledTimes(1);
    expect(statusOf("kokoro")).toBe("Not downloaded · about 90 MB");
  });
});
