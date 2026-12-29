// @vitest-environment jsdom
/**
 * @fileoverview `useOutlineFilterPresets` runtime behaviour: local-first add /
 * remove, duplicate and capacity rejection, the cross-tab `storage` refresh,
 * corrupt-storage fallback, and the signed-in account merge plus best-effort
 * op sync.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { flush } from "./helpers/mount";
import { renderHook, type RenderedHook } from "./helpers/render-hook";
import { act } from "react";

const client = vi.hoisted(() => ({
  fetchUserSettings: vi.fn<() => Promise<{ outlineFilterPresets?: unknown; accountId?: string } | null>>(),
  saveOutlineFilterPresetOp: vi.fn<(op: unknown) => Promise<void>>(),
}));
vi.mock("@debate-ai/round/src/round/user-settings-client", () => client);

type Hook = typeof import("../src/hooks/useOutlineFilterPresets");
let hookModule: Hook;
let rendered: RenderedHook<ReturnType<Hook["useOutlineFilterPresets"]>> | null = null;

const KEY = "outline-filter-presets";

async function render() {
  rendered = await renderHook(() => hookModule.useOutlineFilterPresets());
  await flush(() => {});
  return rendered;
}

beforeEach(async () => {
  localStorage.clear();
  vi.clearAllMocks();
  client.fetchUserSettings.mockResolvedValue(null);
  client.saveOutlineFilterPresetOp.mockResolvedValue(undefined);
  vi.resetModules();
  hookModule = await import("../src/hooks/useOutlineFilterPresets");
});

afterEach(async () => {
  await rendered?.unmount();
  rendered = null;
  vi.unstubAllGlobals();
});

describe("useOutlineFilterPresets", () => {
  it("adds presets locally, trimming names and recording the origin round", async () => {
    const { result } = await render();
    expect(result.current.loaded).toBe(true);
    let ok = false;
    await flush(() => {
      ok = result.current.addPreset("  Drops  ", { onlyUnanswered: true }, "r1");
    });
    expect(ok).toBe(true);
    expect(result.current.presets).toEqual([{ name: "Drops", filter: { onlyUnanswered: true }, roundId: "r1" }]);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(result.current.presets);

    await flush(() => {
      result.current.addPreset("No round", {});
    });
    expect(result.current.presets[1]).toEqual({ name: "No round", filter: {} });
    // Signed out: nothing is sent to the account.
    expect(client.saveOutlineFilterPresetOp).not.toHaveBeenCalled();
  });

  it("rejects a duplicate name (case-insensitive) and a full list", async () => {
    const { result } = await render();
    await flush(() => {
      result.current.addPreset("Drops", {});
    });
    let duplicate = true;
    await flush(() => {
      duplicate = result.current.addPreset("DROPS ", {});
    });
    expect(duplicate).toBe(false);
    expect(result.current.presets).toHaveLength(1);

    const full = Array.from({ length: 50 }, (_, i) => ({ name: `p${i}`, filter: {} }));
    localStorage.setItem(KEY, JSON.stringify(full));
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    });
    expect(result.current.presets).toHaveLength(50);
    let added = true;
    await flush(() => {
      added = result.current.addPreset("one more", {});
    });
    expect(added).toBe(false);
    expect(result.current.presets).toHaveLength(50);
  });

  it("removes a preset by name regardless of case", async () => {
    const { result } = await render();
    await flush(() => {
      result.current.addPreset("Drops", {});
    });
    await flush(() => {
      result.current.addPreset("Keep", {});
    });
    await flush(() => {
      result.current.removePreset("dRoPs");
    });
    expect(result.current.presets.map((p) => p.name)).toEqual(["Keep"]);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toHaveLength(1);
  });

  it("refreshes when another tab writes the key or clears storage, and ignores unrelated keys", async () => {
    const { result } = await render();
    localStorage.setItem(KEY, JSON.stringify([{ name: "Other tab", filter: {} }]));
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    });
    expect(result.current.presets.map((p) => p.name)).toEqual(["Other tab"]);

    localStorage.setItem(KEY, JSON.stringify([]));
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "something-else" }));
    });
    expect(result.current.presets.map((p) => p.name)).toEqual(["Other tab"]);

    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(result.current.presets).toEqual([]);
  });

  it("falls back to no presets for corrupt or invalid stored data", async () => {
    localStorage.setItem(KEY, "{not json");
    let { result } = await render();
    expect(result.current.presets).toEqual([]);
    await rendered?.unmount();

    localStorage.setItem(KEY, JSON.stringify([{ name: "", filter: {} }]));
    ({ result } = await render());
    expect(result.current.presets).toEqual([]);
  });

  it("does not touch storage when it is unavailable", async () => {
    vi.stubGlobal("localStorage", undefined);
    const { result } = await render();
    expect(result.current.presets).toEqual([]);
    let ok = false;
    await flush(() => {
      ok = result.current.addPreset("Memory only", {});
    });
    expect(ok).toBe(true);
    expect(client.saveOutlineFilterPresetOp).not.toHaveBeenCalled();
  });

  it("merges the account's presets on mount when signed in, then syncs add/remove ops", async () => {
    client.fetchUserSettings.mockResolvedValue({
      outlineFilterPresets: [{ name: "Account", filter: { kind: "heading" } }],
    });
    const { result } = await render();
    expect(result.current.presets).toEqual([{ name: "Account", filter: { kind: "heading" } }]);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toHaveLength(1);

    await flush(() => {
      result.current.addPreset("Mine", { speech: "1AC" }, "r2");
    });
    expect(client.saveOutlineFilterPresetOp).toHaveBeenCalledWith({
      addOutlineFilterPreset: { name: "Mine", filter: { speech: "1AC" }, roundId: "r2" },
    });

    await flush(() => {
      result.current.removePreset("Account");
    });
    expect(client.saveOutlineFilterPresetOp).toHaveBeenLastCalledWith({ removeOutlineFilterPreset: "Account" });
  });

  it("keeps a preset whose save failed through a reload, and sends it again", async () => {
    client.fetchUserSettings.mockResolvedValue({ outlineFilterPresets: [], accountId: "u1" });
    client.saveOutlineFilterPresetOp.mockRejectedValueOnce(new Error("offline"));
    const { result } = await render();
    const preset = { name: "Drops", filter: { onlyUnanswered: true }, roundId: "r1" };
    await flush(() => {
      result.current.addPreset(preset.name, preset.filter, preset.roundId);
    });
    await rendered?.unmount();

    vi.resetModules();
    hookModule = await import("../src/hooks/useOutlineFilterPresets");
    const second = await render();
    expect(second.result.current.presets).toEqual([preset]);
    expect(client.saveOutlineFilterPresetOp).toHaveBeenCalledTimes(2);
    expect(client.saveOutlineFilterPresetOp).toHaveBeenLastCalledWith({ addOutlineFilterPreset: preset });
    expect(localStorage.getItem("outline-filter-presets:pendingAccountChanges")).toBeNull();
  });

  it("keeps local presets when the signed-in settings carry no preset list", async () => {
    localStorage.setItem(KEY, JSON.stringify([{ name: "Local", filter: {} }]));
    client.fetchUserSettings.mockResolvedValue({});
    const { result } = await render();
    expect(result.current.presets.map((p) => p.name)).toEqual(["Local"]);
  });

  it("applies changes locally even when the account sync or load fails", async () => {
    client.fetchUserSettings.mockResolvedValueOnce({ outlineFilterPresets: [] });
    client.saveOutlineFilterPresetOp.mockRejectedValue(new Error("offline"));
    const { result } = await render();
    let ok = false;
    await flush(() => {
      ok = result.current.addPreset("Local first", {});
    });
    expect(ok).toBe(true);
    expect(result.current.presets.map((p) => p.name)).toEqual(["Local first"]);
    expect(client.saveOutlineFilterPresetOp).toHaveBeenCalledTimes(1);

    await rendered?.unmount();
    vi.resetModules();
    hookModule = await import("../src/hooks/useOutlineFilterPresets");
    client.fetchUserSettings.mockRejectedValueOnce(new Error("500"));
    const second = await render();
    expect(second.result.current.presets.map((p) => p.name)).toEqual(["Local first"]);
  });
});
