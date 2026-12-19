// @vitest-environment jsdom
/**
 * @fileoverview `setStateInURL`: reading, writing, removing and history modes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { cn, setStateInURL } from "../src/ui/lib/utils";

beforeEach(() => window.history.replaceState({}, "", "/page?keep=1"));
afterEach(() => vi.restoreAllMocks());

describe("cn", () => {
  it("merges conditional classes and resolves tailwind conflicts", () => {
    expect(cn("p-2", false && "hidden", "p-4", ["font-bold"])).toBe("p-4 font-bold");
  });
});

describe("setStateInURL", () => {
  it("reads the current params when called without arguments", () => {
    expect(setStateInURL()).toEqual({ keep: "1" });
    expect(setStateInURL({})).toEqual({ keep: "1" });
    expect(window.location.search).toBe("?keep=1");
  });

  it("writes params with replaceState by default and returns the new state", () => {
    const replace = vi.spyOn(window.history, "replaceState");
    const push = vi.spyOn(window.history, "pushState");
    expect(setStateInURL({ q: "debate", n: "2" })).toEqual({ keep: "1", q: "debate", n: "2" });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?keep=1&q=debate&n=2");
  });

  it("pushes a history entry when asked", () => {
    const push = vi.spyOn(window.history, "pushState");
    setStateInURL({ view: "results" }, { addToBrowserHistory: true });
    expect(push).toHaveBeenCalledTimes(1);
    expect(window.location.search).toContain("view=results");
  });

  it("removes nullish and empty params by default", () => {
    setStateInURL({ a: "1", b: "2", c: "3" });
    setStateInURL({ a: null, b: undefined, c: "" });
    expect(window.location.search).toBe("?keep=1");
  });

  it("keeps empty strings but still skips nullish values when removeNullish is false", () => {
    setStateInURL({ keep: null, blank: "" }, { removeNullish: false });
    expect(window.location.search).toBe("?keep=1&blank=");
  });
});
