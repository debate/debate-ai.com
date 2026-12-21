/**
 * @fileoverview Unit tests for the Debate program momentum (−9..+9) helpers.
 */
import { describe, expect, it } from "vite-plus/test";
import {
  PROGRAM_MOMENTUM_MIN_YEARS,
  emaSeries,
  expandingMean,
  formatProgramMomentum,
  latestProgramMacd,
  latestProgramMomentum,
  macdFromSeries,
  momentumGapToPoints,
  programMomentumFromSeries,
  rollingMean,
  yearlyStrengthShares,
} from "../src/program-momentum";

describe("momentumGapToPoints", () => {
  it("maps each 10% gap to one point, clipped ±3", () => {
    expect(momentumGapToPoints(0)).toBe(0);
    expect(momentumGapToPoints(0.05)).toBe(1);
    expect(momentumGapToPoints(0.14)).toBe(1);
    expect(momentumGapToPoints(0.16)).toBe(2);
    expect(momentumGapToPoints(0.45)).toBe(3);
    expect(momentumGapToPoints(-0.35)).toBe(-3);
    expect(momentumGapToPoints(null)).toBe(0);
    expect(momentumGapToPoints(Number.NaN)).toBe(0);
  });
});

describe("emaSeries / expandingMean / rollingMean", () => {
  it("matches pandas ewm(span=3, adjust=False) on a short series", () => {
    // alpha = 0.5: 1, then 0.5*2+0.5*1=1.5, then 0.5*3+0.5*1.5=2.25
    expect(emaSeries([1, 2, 3], 3)).toEqual([1, 1.5, 2.25]);
  });

  it("builds expanding and rolling means with min_periods=1", () => {
    expect(expandingMean([2, 4, 6])).toEqual([2, 3, 4]);
    expect(rollingMean([2, 4, 6, 8], 3)).toEqual([2, 3, 4, 6]);
  });
});

describe("yearlyStrengthShares", () => {
  it("normalizes each year to share of that year's total", () => {
    const table = new Map([
      ["a", new Map([[2020, 10], [2021, 5]])],
      ["b", new Map([[2020, 30], [2021, 15]])],
    ]);
    const shares = yearlyStrengthShares(table);
    expect(shares.get("a")?.get(2020)).toBeCloseTo(0.25);
    expect(shares.get("b")?.get(2020)).toBeCloseTo(0.75);
    expect(shares.get("a")?.get(2021)).toBeCloseTo(0.25);
  });
});

describe("programMomentumFromSeries", () => {
  it("returns null below the minimum history", () => {
    const years = Array.from({ length: PROGRAM_MOMENTUM_MIN_YEARS - 1 }, (_, i) => 2000 + i);
    const strengths = years.map(() => 0.1);
    expect(programMomentumFromSeries(years, strengths)).toBeNull();
  });

  it("scores a rising program positive and a fading one negative", () => {
    const years = Array.from({ length: 12 }, (_, i) => 2010 + i);
    const rising = years.map((_, i) => 0.05 + i * 0.02);
    const fading = [...rising].reverse();
    const up = programMomentumFromSeries(years, rising)!;
    const down = programMomentumFromSeries(years, fading)!;
    expect(up.total).toBeGreaterThan(0);
    expect(down.total).toBeLessThan(0);
    expect(up.total).toBeGreaterThanOrEqual(-9);
    expect(up.total).toBeLessThanOrEqual(9);
    expect(up.vsAll + up.vs30 + up.vs10).toBe(up.total);
  });

  it("is zero when the series is flat", () => {
    const years = Array.from({ length: 12 }, (_, i) => 2010 + i);
    const flat = years.map(() => 0.2);
    expect(programMomentumFromSeries(years, flat)).toMatchObject({
      total: 0,
      vsAll: 0,
      vs30: 0,
      vs10: 0,
    });
  });
});

describe("macdFromSeries", () => {
  it("returns null below the minimum history (10 seasons)", () => {
    const years = Array.from({ length: 9 }, (_, i) => 2015 + i);
    expect(macdFromSeries(years, years.map(() => 1))).toBeNull();
  });

  it("matches pandas ewm(span=3, adjust=False) EMA on a rising series", () => {
    const years = Array.from({ length: 12 }, (_, i) => 2015 + i);
    const strengths = [120, 130, 125, 140, 150, 145, 160, 180, 210, 230, 240, 260];
    const m = macdFromSeries(years, strengths)!;
    expect(m.ema3).toBeCloseTo(242.236328, 6);
    expect(m.ema10).toBeCloseTo(197.038253, 6);
    expect(m.momentum).toBeCloseTo(45.198076, 6);
    expect(m.signal).toBeCloseTo(40.692378, 6);
    expect(m.histogram).toBeCloseTo(4.505698, 6);
    expect(m.momentumPct).toBeCloseTo(22.938731, 6);
    expect(m.through).toBe(2026);
  });

  it("is zero on a flat series", () => {
    const years = Array.from({ length: 12 }, (_, i) => 2010 + i);
    const flat = years.map(() => 0.2);
    const m = macdFromSeries(years, flat)!;
    expect(m.momentum).toBe(0);
    expect(m.signal).toBe(0);
    expect(m.histogram).toBe(0);
    expect(m.momentumPct).toBe(0);
  });

  it("gives negative momentum for a fading series", () => {
    const years = Array.from({ length: 12 }, (_, i) => 2010 + i);
    const fading = [...Array(12).keys()].reverse().map((i) => 0.05 + i * 0.02);
    const m = macdFromSeries(years, fading)!;
    expect(m.momentum).toBeLessThan(0);
  });
});

describe("latestProgramMacd", () => {
  it("attaches MACD scores only for programs with enough seasons", () => {
    const table = new Map<string, Map<number, number>>();
    const long = new Map<number, number>();
    for (let y = 2000; y <= 2015; y++) { long.set(y, 10); }
    const short = new Map<number, number>();
    for (let y = 2018; y <= 2025; y++) { short.set(y, y === 2025 ? 40 : 5); }
    table.set("long", long);
    table.set("short", short);
    const scores = latestProgramMacd(table);
    expect(scores.has("long")).toBe(true);
    expect(scores.has("short")).toBe(false);
  });

  it("lowers the bar when the whole field is younger than ten seasons", () => {
    const table = new Map<string, Map<number, number>>();
    const a = new Map<number, number>();
    for (let y = 2018; y <= 2025; y++) { a.set(y, y === 2025 ? 40 : 5); }
    table.set("a", a);
    table.set("b", new Map([[2024, 5], [2025, 5]]));
    const scores = latestProgramMacd(table);
    expect(scores.has("a")).toBe(true);
    expect(scores.has("b")).toBe(false);
  });

  it("keeps the most recent year as through", () => {
    const table = new Map<string, Map<number, number>>();
    const long = new Map<number, number>();
    for (let y = 2000; y <= 2015; y++) { long.set(y, 10); }
    table.set("long", long);
    const score = latestProgramMacd(table).get("long")!;
    expect(score.through).toBe(2015);
    expect(score.momentumPct).toBeGreaterThanOrEqual(-3);
    expect(score.momentumPct).toBeLessThanOrEqual(3);
  });
});

describe("latestProgramMomentum", () => {
  it("attaches scores only for programs with enough seasons", () => {
    const table = new Map<string, Map<number, number>>();
    const long = new Map<number, number>();
    const short = new Map<number, number>();
    for (let y = 2000; y <= 2015; y++) {
      long.set(y, 10);
      if (y >= 2012) short.set(y, 10);
    }
    table.set("long", long);
    table.set("short", short);
    const scores = latestProgramMomentum(table);
    expect(scores.has("long")).toBe(true);
    expect(scores.has("short")).toBe(false);
  });

  it("lowers the bar when the whole field is younger than 10 seasons", () => {
    const table = new Map<string, Map<number, number>>();
    const a = new Map<number, number>();
    for (let y = 2018; y <= 2025; y++) a.set(y, y === 2025 ? 40 : 5);
    table.set("a", a);
    table.set("b", new Map([[2024, 5], [2025, 5]]));
    const scores = latestProgramMomentum(table);
    expect(scores.has("a")).toBe(true);
    expect(scores.has("b")).toBe(false);
  });
});

describe("formatProgramMomentum", () => {
  it("formats signed totals with a minus sign", () => {
    expect(formatProgramMomentum(3)).toBe("+3");
    expect(formatProgramMomentum(0)).toBe("0");
    expect(formatProgramMomentum(-4)).toBe("−4");
  });
});
