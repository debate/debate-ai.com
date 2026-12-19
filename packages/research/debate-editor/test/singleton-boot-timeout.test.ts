import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("../src/editor/index", () => ({
  getActiveView: () => null,
  refreshEmbeddedOutline: () => {},
}));

class NoopObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): [] {
    return [];
  }
}
globalThis.ResizeObserver ??= NoopObserver as unknown as typeof ResizeObserver;
globalThis.IntersectionObserver ??= NoopObserver as unknown as typeof IntersectionObserver;
window.matchMedia ??= ((query: string) =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  }) as MediaQueryList) as typeof window.matchMedia;

describe("singleton boot", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("refuses the container before boot and gives up when the engine never mounts a view", async () => {
    const { ensureBooted, getContainer, claim } = await import("../src/react/singleton");
    const realNow = Date.now.bind(Date);
    let calls = 0;
    vi.spyOn(Date, "now").mockImplementation(() => realNow() + calls++ * 20_000);
    const booting = ensureBooted();
    const err = await booting.then(
      () => null,
      (e: Error) => e,
    );
    expect(err).toBeInstanceOf(Error);
    expect(err!.message).toContain("did not finish booting within 30s");
    expect(getContainer()).toBeInstanceOf(HTMLElement);
    expect(ensureBooted()).toBe(booting);
    await expect(claim({ key: "k" }, "<p>x</p>")).rejects.toThrow("did not finish booting");
  }, 30_000);
});
