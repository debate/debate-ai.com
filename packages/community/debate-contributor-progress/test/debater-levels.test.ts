import { describe, expect, it } from "vite-plus/test";
import {
  applyDebaterActivity,
  computeLevelProgress,
  createDebaterLevelState,
  DEBATER_CHALLENGES,
  getChallengeProgress,
  MAX_DEBATER_LEVEL,
  parseDebaterLevelState,
  rankTitleForLevel,
  totalXpForLevel,
  xpToAdvance,
} from "../src/lib/debater-levels";

const DAY1 = Date.parse("2026-09-26T12:00:00Z");
const DAY2 = Date.parse("2026-09-27T12:00:00Z");

describe("level curve", () => {
  it("costs 100 XP for level 2, then 50 more per level", () => {
    expect(xpToAdvance(1)).toBe(100);
    expect(xpToAdvance(2)).toBe(150);
    expect(totalXpForLevel(1)).toBe(0);
    expect(totalXpForLevel(3)).toBe(250);
  });

  it("resolves XP to a level and progress", () => {
    expect(computeLevelProgress(0)).toMatchObject({ level: 1, xpIntoLevel: 0, xpForNextLevel: 100, title: "Novice" });
    expect(computeLevelProgress(99).level).toBe(1);
    expect(computeLevelProgress(100)).toMatchObject({ level: 2, xpIntoLevel: 0, xpForNextLevel: 150 });
    expect(computeLevelProgress(325)).toMatchObject({ level: 3, xpIntoLevel: 75, fraction: 0.375 });
  });

  it("caps at the max level", () => {
    const progress = computeLevelProgress(10_000_000);
    expect(progress).toMatchObject({ level: MAX_DEBATER_LEVEL, isMaxLevel: true, fraction: 1, title: "TOC Legend" });
    expect(computeLevelProgress(totalXpForLevel(MAX_DEBATER_LEVEL)).level).toBe(MAX_DEBATER_LEVEL);
  });

  it("titles ranks by level", () => {
    expect(rankTitleForLevel(4)).toBe("Novice");
    expect(rankTitleForLevel(5)).toBe("JV Debater");
    expect(rankTitleForLevel(12)).toBe("Varsity Debater");
  });
});

describe("applyDebaterActivity", () => {
  it("pays the 'Cut 5 cards' daily challenge once the fifth card is cut, and levels up", () => {
    let state = createDebaterLevelState();
    const first = applyDebaterActivity(state, "card_cut", DAY1);
    // 5 activity XP + 25 "First card" milestone.
    expect(first.xpGained).toBe(30);
    expect(first.completedChallenges.map((c) => c.id)).toEqual(["milestone-first-card"]);
    state = first.state;
    for (let i = 0; i < 3; i += 1) state = applyDebaterActivity(state, "card_cut", DAY1).state;
    const fifth = applyDebaterActivity(state, "card_cut", DAY1);
    expect(fifth.completedChallenges.map((c) => c.id)).toEqual(["daily-cut-5-cards"]);
    expect(fifth.xpGained).toBe(105);
    expect(fifth.state.totalXp).toBe(150);
    expect(fifth.leveledUp).toBe(true);
    expect(fifth.newLevel).toBe(2);
    // A sixth card the same day doesn't pay the daily bonus again.
    expect(applyDebaterActivity(fifth.state, "card_cut", DAY1).xpGained).toBe(5);
  });

  it("pays 'Redo a rebuttal' again the next day but milestones only once", () => {
    const day1 = applyDebaterActivity(createDebaterLevelState(), "rebuttal_redo", DAY1);
    expect(day1.xpGained).toBe(15 + 75);
    expect(applyDebaterActivity(day1.state, "rebuttal_redo", DAY1).xpGained).toBe(15);
    const day2 = applyDebaterActivity(day1.state, "rebuttal_redo", DAY2);
    expect(day2.xpGained).toBe(15 + 75);
    expect(day2.state.daily.dayKey).toBe("2026-09-27");
    expect(day2.state.lifetimeCounts.rebuttal_redo).toBe(2);
  });

  it("handles bulk counts and zero counts", () => {
    const bulk = applyDebaterActivity(createDebaterLevelState(), "card_cut", DAY1, 5);
    expect(bulk.xpGained).toBe(25 + 25 + 100);
    expect(bulk.state.recentXp.map((event) => event.label)).toContain("Cut a card ×5");
    const none = applyDebaterActivity(bulk.state, "card_cut", DAY1, 0);
    expect(none.xpGained).toBe(0);
    expect(none.state.totalXp).toBe(bulk.state.totalXp);
  });

  it("never mutates the input state", () => {
    const state = createDebaterLevelState("2026-09-26");
    const snapshot = JSON.stringify(state);
    applyDebaterActivity(state, "practice_round", DAY1);
    expect(JSON.stringify(state)).toBe(snapshot);
  });
});

describe("getChallengeProgress", () => {
  it("reads yesterday's daily counts as zero", () => {
    const { state } = applyDebaterActivity(createDebaterLevelState(), "card_cut", DAY1, 3);
    const today = getChallengeProgress(state, "2026-09-26").find((p) => p.challenge.id === "daily-cut-5-cards");
    expect(today).toMatchObject({ current: 3, isComplete: false });
    const tomorrow = getChallengeProgress(state, "2026-09-27").find((p) => p.challenge.id === "daily-cut-5-cards");
    expect(tomorrow).toMatchObject({ current: 0, isComplete: false });
    const milestone = getChallengeProgress(state, "2026-09-27").find((p) => p.challenge.id === "milestone-cards-50");
    expect(milestone?.current).toBe(3);
  });
});

describe("parseDebaterLevelState", () => {
  it("round-trips a valid state and rejects malformed ones", () => {
    const { state } = applyDebaterActivity(createDebaterLevelState(), "practice_win", DAY1);
    expect(parseDebaterLevelState(JSON.parse(JSON.stringify(state)))).toEqual(state);
    expect(parseDebaterLevelState(null)).toBeNull();
    expect(parseDebaterLevelState({ totalXp: -1 })).toBeNull();
    expect(parseDebaterLevelState({ ...state, lifetimeCounts: { card_cut: -1 } })).toBeNull();
  });

  it("drops activity kinds it doesn't know instead of rejecting the whole state", () => {
    const { state } = applyDebaterActivity(createDebaterLevelState(), "practice_win", DAY1);
    const parsed = parseDebaterLevelState({ ...state, lifetimeCounts: { ...state.lifetimeCounts, bogus: 1 } });
    expect(parsed?.lifetimeCounts).toEqual(state.lifetimeCounts);
  });

  it("pays Online Challenge kinds their flat XP", () => {
    const played = applyDebaterActivity(createDebaterLevelState(), "challenge_played", DAY1, 1, []);
    const won = applyDebaterActivity(played.state, "challenge_won", DAY1, 1, []);
    const boosted = applyDebaterActivity(won.state, "challenge_boost", DAY1, 4, []);
    expect([played.xpGained, won.xpGained, boosted.xpGained]).toEqual([20, 40, 40]);
  });

  it("pays teammate signup grants +100 XP", () => {
    const result = applyDebaterActivity(createDebaterLevelState(), "teammate_signup", DAY1, 1, []);
    expect(result.xpGained).toBe(100);
    expect(result.state.lifetimeCounts.teammate_signup).toBe(1);
  });
});

describe("applyDebaterActivity event ledger", () => {
  it("stamps the activity event with a unique id and its count", () => {
    const a = applyDebaterActivity(createDebaterLevelState(), "card_cut", DAY1, 2, undefined, undefined, "evt");
    expect(a.state.recentXp.at(-1)).toMatchObject({ id: "evt", source: "card_cut", count: 2 });
    const b = applyDebaterActivity(createDebaterLevelState(), "card_cut", DAY1);
    const c = applyDebaterActivity(createDebaterLevelState(), "card_cut", DAY1);
    expect(b.state.recentXp[0]?.id).toBeTruthy();
    expect(b.state.recentXp[0]?.id).not.toBe(c.state.recentXp[0]?.id);
  });

  it("gives challenge bonuses their own id derived from the event", () => {
    let state = createDebaterLevelState();
    let last = applyDebaterActivity(state, "card_cut", DAY1, 1, undefined, undefined, "e1");
    for (let i = 0; i < 6 && last.completedChallenges.length === 0; i += 1) {
      state = last.state;
      last = applyDebaterActivity(state, "card_cut", DAY1, 1, undefined, undefined, `e${i + 2}`);
    }
    const bonus = last.state.recentXp.find((e) => e.source !== "card_cut");
    if (bonus) expect(bonus.id).toMatch(/^e\d+:/);
  });
});

describe("per-device daily tallies", () => {
  it("tracks today's counts per device and resets on a new day", () => {
    const s0 = createDebaterLevelState();
    const s1 = applyDebaterActivity(s0, "card_cut", DAY1, 2, DEBATER_CHALLENGES, "dev-a").state;
    expect(s1.ledger?.devices["dev-a"].daily).toEqual({ dayKey: "2026-09-26", counts: { card_cut: 2 } });
    const s2 = applyDebaterActivity(s1, "card_cut", DAY1, 1, DEBATER_CHALLENGES, "dev-a").state;
    expect(s2.ledger?.devices["dev-a"].daily?.counts.card_cut).toBe(3);
    const s3 = applyDebaterActivity(s2, "card_cut", DAY2, 1, DEBATER_CHALLENGES, "dev-a").state;
    expect(s3.ledger?.devices["dev-a"].daily).toEqual({ dayKey: "2026-09-27", counts: { card_cut: 1 } });
  });

  it("snapshots today's counts into the base when the ledger starts", () => {
    const s1 = applyDebaterActivity(createDebaterLevelState(), "card_cut", DAY1).state;
    const s2 = applyDebaterActivity(s1, "card_cut", DAY1, 1, DEBATER_CHALLENGES, "dev-a").state;
    expect(s2.ledger?.base.daily).toEqual({ dayKey: "2026-09-26", counts: { card_cut: 1 } });
  });

  it("round-trips daily tallies and tolerates entries without one", () => {
    const s = applyDebaterActivity(createDebaterLevelState(), "card_cut", DAY1, 1, DEBATER_CHALLENGES, "dev-a").state;
    expect(parseDebaterLevelState(JSON.parse(JSON.stringify(s)))?.ledger).toEqual(s.ledger);
    const legacy = JSON.parse(JSON.stringify(s));
    delete legacy.ledger.devices["dev-a"].daily;
    expect(parseDebaterLevelState(legacy)?.ledger?.devices["dev-a"].daily).toBeUndefined();
  });
});
