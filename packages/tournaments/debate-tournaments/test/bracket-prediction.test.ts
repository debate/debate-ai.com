import { describe, expect, it } from "vite-plus/test";
import { buildBracket } from "../src/ui/bracket";
import {
  collectBracketTeams,
  formatChampionPercent,
  predictBracket,
  ratingWinProbability,
  resolveMatchup,
  simulateBracketPlaces,
} from "../src/ui/bracket-prediction";
import type { RoundSchematic } from "../src/ui/client";
import elims from "./fixtures/ucla-2026-opld-elims.json";

const columns = buildBracket(elims as unknown as RoundSchematic[]);

/** Deterministic RNG that walks a fixed sequence, then repeats the last value. */
function seq(...values: number[]): () => number {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)]!;
}

describe("ratingWinProbability", () => {
  it("is even when both sides lack a rating", () => {
    expect(ratingWinProbability(null, null)).toBe(0.5);
    expect(ratingWinProbability(undefined, undefined)).toBe(0.5);
  });

  it("favors the rated side when the other is unmatched", () => {
    expect(ratingWinProbability(80, null)).toBe(0.65);
    expect(ratingWinProbability(null, 80)).toBe(0.35);
  });

  it("favors the higher rating and sums to one with the reverse", () => {
    const p = ratingWinProbability(90, 70);
    expect(p).toBeGreaterThan(0.5);
    expect(p + ratingWinProbability(70, 90)).toBeCloseTo(1, 12);
    expect(ratingWinProbability(75, 75)).toBeCloseTo(0.5, 12);
  });
});

describe("formatChampionPercent", () => {
  it("rounds to a whole percent", () => {
    expect(formatChampionPercent(0.284)).toBe("28%");
    expect(formatChampionPercent(1)).toBe("100%");
    expect(formatChampionPercent(0)).toBe("0%");
  });
});

describe("collectBracketTeams", () => {
  it("lists each entry once and attaches ratings by id", () => {
    const ratings = new Map<number, number>();
    const first = columns[0].slots[0]!.entries[0];
    ratings.set(first.id, 88.5);
    const teams = collectBracketTeams(columns, ratings);
    expect(teams.length).toBeGreaterThan(8);
    expect(new Set(teams.map((t) => t.id)).size).toBe(teams.length);
    expect(teams.find((t) => t.id === first.id)?.rating).toBe(88.5);
    expect(teams.filter((t) => t.rating == null).length).toBe(teams.length - 1);
  });
});

describe("resolveMatchup", () => {
  const slot = columns[0].slots.find((s) => s && s.entries.length >= 2 && s.winnerId != null)!;

  it("keeps a posted winner", () => {
    expect(resolveMatchup(slot, new Map(), () => 0)).toBe(slot.winnerId);
  });

  it("draws an undecided matchup from ratings", () => {
    const [a, b] = slot.entries;
    const open = { ...slot, winnerId: null, decidedBy: null as null };
    const ratings = new Map([
      [a.id, 95],
      [b.id, 50],
    ]);
    expect(resolveMatchup(open, ratings, () => 0.01)).toBe(a.id);
    expect(resolveMatchup(open, ratings, () => 0.99)).toBe(b.id);
  });
});

describe("simulateBracketPlaces", () => {
  it("names the posted finalist as champion when the final is decided", () => {
    const field = collectBracketTeams(columns);
    const places = simulateBracketPlaces(columns, new Map(), field, seq(0.5));
    const final = columns[columns.length - 1].slots[0]!;
    expect(places.get(final.winnerId!)).toBe(1);
    const runnerUp = final.entries.find((e) => e.id !== final.winnerId)!;
    expect(places.get(runnerUp.id)).toBe(2);
  });
});

describe("predictBracket", () => {
  it("puts the posted champion first with ~100% when the bracket is finished", () => {
    const prediction = predictBracket(columns, new Map(), { simulations: 50, random: seq(0.5) });
    const final = columns[columns.length - 1].slots[0]!;
    const champ = prediction.championOdds[0];
    expect(champ.team.id).toBe(final.winnerId);
    expect(champ.championChance).toBe(1);
    expect(prediction.finishingOrder[0].team.id).toBe(final.winnerId);
    expect(prediction.fieldCount).toBeGreaterThan(0);
    expect(prediction.simulations).toBe(50);
  });

  it("raises a higher-rated team's odds when the final is still open", () => {
    const final = columns[columns.length - 1].slots[0]!;
    const [a, b] = final.entries;
    const openFinal = {
      ...columns[columns.length - 1],
      slots: [{ ...final, winnerId: null, decidedBy: null }],
    };
    const openColumns = [...columns.slice(0, -1), openFinal];
    const ratings = new Map([
      [a.id, 95],
      [b.id, 55],
    ]);
    const prediction = predictBracket(openColumns, ratings, { simulations: 400, random: Math.random, topN: 4 });
    const favorite = prediction.championOdds.find((row) => row.team.id === a.id)!;
    const underdog = prediction.championOdds.find((row) => row.team.id === b.id)!;
    expect(favorite.championChance).toBeGreaterThan(underdog.championChance);
    expect(favorite.championChance).toBeGreaterThan(0.7);
    expect(prediction.ratedCount).toBe(2);
  });

  it("limits both lists to topN", () => {
    const prediction = predictBracket(columns, new Map(), { simulations: 20, topN: 3, random: seq(0.5) });
    expect(prediction.championOdds).toHaveLength(3);
    expect(prediction.finishingOrder).toHaveLength(3);
  });
});
