/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { setStateInURL } from "../../src/ui/lib/utils";

beforeEach(() => {
  window.history.replaceState(null, "", "/search?view=list&q=debate");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("setStateInURL", () => {
  it("only reads the current parameters when given no state", () => {
    const replace = vi.spyOn(window.history, "replaceState");
    expect(setStateInURL()).toEqual({ view: "list", q: "debate" });
    expect(setStateInURL({})).toEqual({ view: "list", q: "debate" });
    expect(replace).not.toHaveBeenCalled();
  });

  it("sets and overwrites parameters in place, replacing the history entry", () => {
    const push = vi.spyOn(window.history, "pushState");
    const result = setStateInURL({ view: "grid", page: "2" });
    expect(result).toEqual({ view: "grid", q: "debate", page: "2" });
    expect(window.location.search).toBe("?view=grid&q=debate&page=2");
    expect(push).not.toHaveBeenCalled();
  });

  it("pushes a new history entry when asked, so Back works", () => {
    const push = vi.spyOn(window.history, "pushState");
    setStateInURL({ view: "results" }, { addToBrowserHistory: true });
    expect(push).toHaveBeenCalledTimes(1);
    expect(window.location.search).toContain("view=results");
  });

  it("removes parameters set to null, undefined or an empty string", () => {
    window.history.replaceState(null, "", "/search?a=1&b=2&c=3&d=4");
    expect(setStateInURL({ a: null, b: undefined, c: "" })).toEqual({ d: "4" });
    expect(window.location.search).toBe("?d=4");
  });

  it("keeps an empty string when nullish removal is switched off", () => {
    setStateInURL({ q: "" }, { removeNullish: false });
    expect(new URL(window.location.href).searchParams.get("q")).toBe("");
  });

  it("leaves a parameter untouched for null or undefined when removal is off", () => {
    setStateInURL({ q: null, view: undefined }, { removeNullish: false });
    expect(window.location.search).toBe("?view=list&q=debate");
  });

  it("does nothing on the server", () => {
    vi.stubGlobal("window", undefined);
    expect(setStateInURL({ q: "x" })).toBeUndefined();
  });
});
