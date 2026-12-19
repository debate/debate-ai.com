// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { cn as uiCn, setStateInURL } from "../../src/ui/lib/utils";
import { cn as leaderboardCn, setStateInURL as leaderboardSetStateInURL } from "../../src/leaderboard/ui/lib/utils";

describe("cn", () => {
  it.each([
    ["ui", uiCn],
    ["leaderboard ui", leaderboardCn],
  ])("merges conflicting tailwind classes and drops falsy values (%s)", (_name, cn) => {
    expect(cn("px-2 py-1", false && "hidden", undefined, "px-4")).toBe("py-1 px-4");
    expect(cn(["a", { b: true, c: false }])).toBe("a b");
  });
});

describe.each([
  ["ui", setStateInURL],
  ["leaderboard ui", leaderboardSetStateInURL],
])("setStateInURL (%s)", (_name, fn) => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/rankings?view=schools&q=harvard");
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reads the current parameters when called without a state object", () => {
    expect(fn()).toEqual({ view: "schools", q: "harvard" });
  });

  it("reads without touching history for an empty state object", () => {
    const replace = vi.spyOn(window.history, "replaceState");
    expect(fn({})).toEqual({ view: "schools", q: "harvard" });
    expect(replace).not.toHaveBeenCalled();
  });

  it("sets parameters and replaces the history entry by default", () => {
    const replace = vi.spyOn(window.history, "replaceState");
    const push = vi.spyOn(window.history, "pushState");
    const result = fn({ view: "teams", page: "2" });
    expect(result).toEqual({ view: "teams", q: "harvard", page: "2" });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?view=teams&q=harvard&page=2");
  });

  it("pushes a history entry when asked", () => {
    const push = vi.spyOn(window.history, "pushState");
    fn({ view: "results" }, { addToBrowserHistory: true });
    expect(push).toHaveBeenCalledTimes(1);
    expect(window.location.search).toContain("view=results");
  });

  it("removes null, undefined and empty values by default", () => {
    const result = fn({ view: null, q: "", extra: undefined });
    expect(result).toEqual({});
    expect(window.location.search).toBe("");
  });

  it("keeps empty strings but still skips null when removeNullish is false", () => {
    const result = fn({ q: "", view: null }, { removeNullish: false });
    expect(result).toEqual({ view: "schools", q: "" });
  });

  it("returns undefined during server-side rendering", () => {
    vi.stubGlobal("window", undefined);
    try {
      expect(fn({ a: "b" })).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
