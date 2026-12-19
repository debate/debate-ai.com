/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  status: vi.fn(),
  hydrate: vi.fn(),
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
}));

vi.mock("@debate-ai/research-evidence/src/account-sync/bulk-storage", () => ({
  getBulkStorageStatus: mocks.status,
  hydrateBulkStorage: mocks.hydrate,
  subscribeBulkStorage: mocks.subscribe,
}));

import { DeviceStorageSettings } from "../../../src/components/settings/DeviceStorageSettings";
import { EXTENSION_STORE_URL } from "../../../src/lib/config/site";
import { bodyText, cleanup, flush, installDomShims, mount } from "../../helpers/dom";

const base = {
  backend: "indexeddb",
  extensionConnected: false,
  insideExtension: false,
  persisted: false,
  usage: null as number | null,
  quota: null as number | null,
};
let listener: () => void;

beforeAll(() => installDomShims());
beforeEach(() => {
  mocks.status.mockResolvedValue({ ...base });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.subscribe.mockImplementation((cb: () => void) => {
    listener = cb;
    return mocks.unsubscribe;
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function row(label: string): string | undefined {
  const dt = [...document.querySelectorAll("dt")].find((el) => el.textContent === label);
  return dt?.nextElementSibling?.textContent ?? undefined;
}

async function render() {
  mount(<DeviceStorageSettings />);
  await flush();
}

describe("DeviceStorageSettings", () => {
  it("explains where data lives, linking the extension store", async () => {
    mocks.status.mockReturnValue(new Promise(() => {}));
    mount(<DeviceStorageSettings />);
    await flush();
    expect(bodyText()).toContain("Storage on this device");
    const link = document.querySelector<HTMLAnchorElement>("a")!;
    expect(link.href).toBe(EXTENSION_STORE_URL);
    expect(link.rel).toBe("noreferrer");
    expect(document.querySelector("dl")).toBeNull();
  });

  it("hydrates the bulk store, then reads its status", async () => {
    await render();
    expect(mocks.hydrate).toHaveBeenCalledTimes(1);
    expect(mocks.status).toHaveBeenCalled();
    expect(row("Offline copy:")).toBe("Browser database (IndexedDB)");
  });

  it("reports a session-only copy when no durable backend exists", async () => {
    mocks.status.mockResolvedValue({ ...base, backend: "memory" });
    await render();
    expect(row("Offline copy:")).toBe("This session only");
  });

  it("shows quota use, formatted, with 'Not connected' and 'No' for an ordinary browser", async () => {
    mocks.status.mockResolvedValue({ ...base, usage: 512, quota: 5 * 1024 ** 3 });
    await render();
    expect(row("Browser extension:")).toBe("Not connected");
    expect(row("Used:")).toBe("512 B of 5.0 GB available to this site");
    expect(row("Protected from cleanup:")).toBe("No");
  });

  it.each([
    [1536, "1.5 KB"],
    [50 * 1024 * 1024, "50 MB"],
    [3.25 * 1024 ** 3, "3.3 GB"],
    [2 * 1024 ** 4, "2.0 TB"],
    [5000 * 1024 ** 4, "5000 TB"],
  ])("formats %d bytes as %s", async (usage, expected) => {
    mocks.status.mockResolvedValue({ ...base, usage, quota: usage });
    await render();
    expect(row("Used:")).toBe(`${expected} of ${expected} available to this site`);
  });

  it("omits the quota line when the browser reports no estimate", async () => {
    await render();
    expect(row("Used:")).toBeUndefined();
  });

  it("calls a connected extension unlimited and hides the quota", async () => {
    mocks.status.mockResolvedValue({ ...base, extensionConnected: true, usage: 10, quota: 100 });
    await render();
    expect(row("Browser extension:")).toBe("Connected — unlimited storage");
    expect(row("Used:")).toBeUndefined();
    expect(row("Protected from cleanup:")).toBe("Yes");
  });

  it("says so when running inside the extension", async () => {
    mocks.status.mockResolvedValue({ ...base, insideExtension: true });
    await render();
    expect(row("Browser extension:")).toBe("Running inside the extension — unlimited");
  });

  it("marks persisted storage as protected", async () => {
    mocks.status.mockResolvedValue({ ...base, persisted: true });
    await render();
    expect(row("Protected from cleanup:")).toBe("Yes");
  });

  it("refreshes when the store announces a change, and unsubscribes on unmount", async () => {
    await render();
    mocks.status.mockResolvedValue({ ...base, backend: "memory" });
    act(() => listener());
    await flush();
    expect(row("Offline copy:")).toBe("This session only");
    cleanup();
    expect(mocks.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("ignores a status that arrives after unmount", async () => {
    let resolve!: (value: unknown) => void;
    mocks.status.mockReturnValue(new Promise((r) => (resolve = r)));
    const view = mount(<DeviceStorageSettings />);
    await flush();
    view.unmount();
    resolve({ ...base });
    await flush();
    expect(document.body.textContent).toBe("");
  });
});
