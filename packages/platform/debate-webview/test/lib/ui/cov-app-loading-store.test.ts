import { afterEach, describe, expect, it } from "vite-plus/test";

import {
  DEFAULT_LOADING_FADE_OUT_MS,
  DEFAULT_LOADING_SHOW_DELAY_MS,
  beginLoading,
  finishLoading,
  resetLoading,
  setLoading,
  useLoadingStore,
} from "../../../src/lib/ui/loading-store";

const state = () => {
  const { isActive, label, passthrough, depth } = useLoadingStore.getState();
  return { isActive, label, passthrough, depth };
};

afterEach(() => resetLoading());

describe("loading store", () => {
  it("is idle to begin with and exposes the overlay timing defaults", () => {
    expect(state()).toEqual({ isActive: false, label: null, passthrough: false, depth: 0 });
    expect(DEFAULT_LOADING_FADE_OUT_MS).toBe(400);
    expect(DEFAULT_LOADING_SHOW_DELAY_MS).toBe(1000);
  });

  it("counts nested loads and stays active until every one finishes", () => {
    beginLoading("Loading round");
    beginLoading("Loading cards");
    expect(state()).toEqual({ isActive: true, label: "Loading cards", passthrough: false, depth: 2 });
    finishLoading();
    expect(state()).toEqual({ isActive: true, label: "Loading cards", passthrough: false, depth: 1 });
    finishLoading();
    expect(state()).toEqual({ isActive: false, label: null, passthrough: false, depth: 0 });
  });

  it("records passthrough only for the load that asked for it, and clears it at the end", () => {
    beginLoading("x", { passthrough: true });
    expect(state().passthrough).toBe(true);
    beginLoading();
    expect(state()).toMatchObject({ label: null, passthrough: false });
    finishLoading();
    finishLoading();
    expect(state().passthrough).toBe(false);
  });

  it("never lets the depth go below zero", () => {
    finishLoading();
    finishLoading();
    expect(state()).toEqual({ isActive: false, label: null, passthrough: false, depth: 0 });
  });

  it("setLoading switches directly, resetting nesting", () => {
    beginLoading("a");
    beginLoading("b");
    setLoading(true, "Saving", { passthrough: true });
    expect(state()).toEqual({ isActive: true, label: "Saving", passthrough: true, depth: 1 });
    setLoading(true);
    expect(state()).toEqual({ isActive: true, label: null, passthrough: false, depth: 1 });
    setLoading(false, "ignored", { passthrough: true });
    expect(state()).toEqual({ isActive: false, label: null, passthrough: false, depth: 0 });
  });

  it("resetLoading clears everything regardless of nesting", () => {
    beginLoading("a", { passthrough: true });
    beginLoading("b");
    resetLoading();
    expect(state()).toEqual({ isActive: false, label: null, passthrough: false, depth: 0 });
  });
});
