/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ fetchSettings: vi.fn(), saveRead: vi.fn(), saveLiked: vi.fn() }));
vi.mock("@debate-ai/round", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/round")>()),
  fetchUserSettings: mocks.fetchSettings,
  saveNewsReadOp: mocks.saveRead,
  saveNewsLikedOp: mocks.saveLiked,
}));

import { useNewsStreamSync } from "../../../src/lib/hooks/useNewsStreamSync";
import { flush, renderHook } from "../../helpers/render-hook";

beforeEach(() => {
  mocks.saveRead.mockResolvedValue(undefined);
  mocks.saveLiked.mockResolvedValue(undefined);
});
afterEach(() => vi.clearAllMocks());

describe("useNewsStreamSync", () => {
  it("hydrates the read and liked ids from the signed-in settings", async () => {
    mocks.fetchSettings.mockResolvedValue({ newsRead: ["a"], newsLiked: ["b", "c"] });
    const { result } = await renderHook(() => useNewsStreamSync());
    expect(await result.current.hydrate()).toEqual({ read: ["a"], liked: ["b", "c"] });
  });

  it("defaults missing lists to empty", async () => {
    mocks.fetchSettings.mockResolvedValue({});
    const { result } = await renderHook(() => useNewsStreamSync());
    expect(await result.current.hydrate()).toEqual({ read: [], liked: [] });
  });

  it("returns null and never pushes when signed out", async () => {
    mocks.fetchSettings.mockResolvedValue(null);
    const { result } = await renderHook(() => useNewsStreamSync());
    expect(await result.current.hydrate()).toBeNull();
    result.current.pushRead("a");
    result.current.pushLiked("a", true);
    expect(mocks.saveRead).not.toHaveBeenCalled();
    expect(mocks.saveLiked).not.toHaveBeenCalled();
  });

  it("returns null and does not push after a failed load", async () => {
    mocks.fetchSettings.mockRejectedValue(new Error("500"));
    const { result } = await renderHook(() => useNewsStreamSync());
    expect(await result.current.hydrate()).toBeNull();
    result.current.pushRead("a");
    expect(mocks.saveRead).not.toHaveBeenCalled();
  });

  it("pushes reads and like toggles as per-item operations once hydrated", async () => {
    mocks.fetchSettings.mockResolvedValue({});
    const { result } = await renderHook(() => useNewsStreamSync());
    await result.current.hydrate();
    result.current.pushRead("n1");
    result.current.pushLiked("n2", true);
    result.current.pushLiked("n3", false);
    expect(mocks.saveRead).toHaveBeenCalledWith({ recordNewsRead: "n1" });
    expect(mocks.saveLiked).toHaveBeenNthCalledWith(1, { addNewsLiked: "n2" });
    expect(mocks.saveLiked).toHaveBeenNthCalledWith(2, { removeNewsLiked: "n3" });
  });

  it("swallows push failures so the local change is never blocked", async () => {
    mocks.fetchSettings.mockResolvedValue({});
    mocks.saveRead.mockRejectedValue(new Error("offline"));
    mocks.saveLiked.mockRejectedValue(new Error("offline"));
    const { result } = await renderHook(() => useNewsStreamSync());
    await result.current.hydrate();
    expect(() => {
      result.current.pushRead("n1");
      result.current.pushLiked("n2", true);
    }).not.toThrow();
    await flush();
  });

  it("returns stable callbacks across renders", async () => {
    const { result, rerender } = await renderHook(() => useNewsStreamSync());
    const first = result.current;
    await rerender(undefined);
    expect(result.current.hydrate).toBe(first.hydrate);
    expect(result.current.pushRead).toBe(first.pushRead);
    expect(result.current.pushLiked).toBe(first.pushLiked);
  });
});
