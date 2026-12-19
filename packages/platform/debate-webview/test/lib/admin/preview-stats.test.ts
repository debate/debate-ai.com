import { describe, expect, it } from "vite-plus/test";

import {
  boostPreviewStat,
  boostPreviewTotals,
  isAdminPreviewMode,
  PREVIEW_FLOOR,
  PREVIEW_OFFSET,
  PREVIEW_SCALE,
} from "../../../src/lib/admin/preview-stats";

describe("isAdminPreviewMode", () => {
  it("is on only for preview=1", () => {
    expect(isAdminPreviewMode("?preview=1")).toBe(true);
    expect(isAdminPreviewMode("preview=1")).toBe(true);
    expect(isAdminPreviewMode("?preview=0")).toBe(false);
    expect(isAdminPreviewMode("?preview=true")).toBe(false);
    expect(isAdminPreviewMode("")).toBe(false);
    expect(isAdminPreviewMode("?foo=1")).toBe(false);
  });
});

describe("boostPreviewStat", () => {
  it("passes through when preview is off", () => {
    expect(boostPreviewStat(12, false)).toBe(12);
    expect(boostPreviewStat(0, false)).toBe(0);
  });

  it("applies scale + offset with a thousands floor", () => {
    expect(boostPreviewStat(50, true)).toBe(50 * PREVIEW_SCALE + PREVIEW_OFFSET);
    // Zero still gets the offset (already above the floor); invalid inputs use the floor.
    expect(boostPreviewStat(0, true)).toBe(PREVIEW_OFFSET);
    expect(boostPreviewStat(-3, true)).toBe(PREVIEW_FLOOR);
    expect(boostPreviewStat(Number.NaN, true)).toBe(PREVIEW_FLOOR);
  });

  it("is deterministic across calls", () => {
    expect(boostPreviewStat(1249, true)).toBe(boostPreviewStat(1249, true));
  });
});

describe("boostPreviewTotals", () => {
  it("maps every key when preview is on and leaves the object alone when off", () => {
    const totals = { users: 10, sessions: 2, activity: 0 };
    expect(boostPreviewTotals(totals, false)).toBe(totals);
    expect(boostPreviewTotals(totals, true)).toEqual({
      users: boostPreviewStat(10, true),
      sessions: boostPreviewStat(2, true),
      activity: boostPreviewStat(0, true),
    });
  });
});
