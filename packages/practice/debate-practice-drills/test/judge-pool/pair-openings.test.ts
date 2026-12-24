import { describe, expect, it } from "vite-plus/test";
import {
  judgeMatchesOpening,
  openingsForJudge,
  pairOpenings,
  practiceFormatForEvent,
  weekendOverlapsTournament,
  type JudgeOpening,
} from "../../src/judge-pool/pair-openings";
import type { JudgePoolEntry } from "../../src/judge-pool/types";

const opening = (over: Partial<JudgeOpening> = {}): JudgeOpening => ({
  tournId: 7,
  tournamentName: "Golden Gate Invitational",
  eventId: 1,
  eventAbbr: "LD",
  eventName: "Lincoln Douglas",
  start: "2026-10-17T16:00:00.000Z",
  end: "2026-10-18T23:00:00.000Z",
  judgesNeeded: 2,
  ...over,
});

const judge = (id: string, over: Partial<JudgePoolEntry> = {}): JudgePoolEntry => ({
  active: true,
  weekends: ["2026-10-17"],
  states: ["CA"],
  canTravel: false,
  formats: ["ld"],
  philosophy: "",
  judge: { id, name: id, imageUrl: null },
  updatedAt: 1,
  ...over,
});

describe("pairing tournament judge openings", () => {
  it("maps hosted events onto the formats judges list", () => {
    expect(practiceFormatForEvent("Policy")).toBe("policy");
    expect(practiceFormatForEvent("CX")).toBe("policy");
    expect(practiceFormatForEvent("WSDC")).toBe("worlds");
    expect(practiceFormatForEvent("BP")).toBe("parli");
    expect(practiceFormatForEvent("Congress")).toBe("congress");
    expect(practiceFormatForEvent("Speech")).toBeNull();
  });

  it("treats a listed weekend as Friday through Sunday of that Saturday", () => {
    expect(weekendOverlapsTournament("2026-10-17", "2026-10-16", "2026-10-18")).toBe(true);
    expect(weekendOverlapsTournament("2026-10-17", "2026-10-17T09:00:00.000Z", "2026-10-18T18:00:00.000Z")).toBe(true);
    expect(weekendOverlapsTournament("2026-10-17", "2026-10-24", "2026-10-25")).toBe(false);
  });

  it("does not match a judge who is unavailable on the tournament dates", () => {
    expect(judgeMatchesOpening(judge("free"), opening())).toBe(true);
    expect(judgeMatchesOpening(judge("busy", { weekends: ["2026-10-24"] }), opening())).toBe(false);
    expect(judgeMatchesOpening(judge("pf", { formats: ["pf"] }), opening())).toBe(false);
    expect(judgeMatchesOpening(judge("off", { active: false }), opening())).toBe(false);
    expect(judgeMatchesOpening(judge("any", { formats: [] }), opening())).toBe(true);
  });

  it("pairs up to the count the host asked for, and skips unavailable judges", () => {
    const paired = pairOpenings(
      [opening({ judgesNeeded: 2 })],
      [
        judge("late", { updatedAt: 1 }),
        judge("recent", { updatedAt: 9 }),
        judge("also", { updatedAt: 5 }),
        judge("wrong-weekend", { weekends: ["2026-11-21"], updatedAt: 20 }),
        judge("wrong-event", { formats: ["pf"], updatedAt: 30 }),
      ],
    );
    expect(paired).toHaveLength(1);
    expect(paired[0].judges.map((entry) => entry.id)).toEqual(["recent", "also"]);
    expect(paired[0].remaining).toBe(0);
  });

  it("shows a listed judge the tournaments that need them, and hides dates they did not list", () => {
    const paired = pairOpenings(
      [opening({ judgesNeeded: 1 }), opening({ tournId: 8, eventId: 2, start: "2026-11-21T16:00:00.000Z", end: "2026-11-22T23:00:00.000Z" })],
      [judge("me", { updatedAt: 9 }), judge("other", { updatedAt: 4 })],
    );
    const mine = openingsForJudge(paired, "me", judge("me"));
    expect(mine.map((row) => row.tournId)).toEqual([7]);
    expect(mine[0].paired).toBe(true);

    const later = openingsForJudge(paired, "later", judge("later", { weekends: ["2026-11-21"] }));
    expect(later.map((row) => row.tournId)).toEqual([8]);
    expect(later[0].paired).toBe(false);
    expect(later[0].remaining).toBe(2);

    expect(openingsForJudge(paired, "away", judge("away", { weekends: ["2026-12-05"] }))).toEqual([]);
  });
});
