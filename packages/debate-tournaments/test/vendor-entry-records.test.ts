/**
 * Unit-covers the post-SQL aggregation in vendored entryRecords by stubbing
 * kysely's sql tagged template.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const executeQueue: Array<{ rows: unknown[] }> = [];

vi.mock("kysely", () => {
  const sql = (..._args: unknown[]) => ({
    execute: async () => executeQueue.shift() ?? { rows: [] },
  });
  return { sql };
});

vi.mock("../vendor/tabroom-build/indexcards/api/data/database.js", () => ({ db: {} }));

import { entryRecords } from "../vendor/tabroom-build/indexcards/api/services/results/entryRecords.js";

function debateRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    code: "AffA",
    name: "Ada & Ned",
    eventId: 10,
    eventName: "Varsity LD",
    eventAbbr: "LD",
    eventType: "debate",
    nsdaCategory: null,
    roundId: 20,
    roundType: "prelim",
    roundName: "1",
    roundLabel: "Round 1",
    roomId: 30,
    roomName: "A1",
    roomUrl: null,
    roundPublished: 1,
    postPrimary: 3,
    postSecondary: 3,
    judgeId: 40,
    judgeFirst: "Pat",
    judgeMiddle: null,
    judgeLast: "Judge",
    studentId: 11,
    studentFirst: "Ada",
    studentMiddle: null,
    studentLast: "Aff",
    sectionId: 50,
    sectionPublish: 0,
    sectionBye: 0,
    bye: 0,
    forfeit: 0,
    chair: 1,
    side: 1,
    speakerorder: 1,
    scoreId: 60,
    scoreTag: "winloss",
    scoreValue: 1,
    paradigm: 99,
    onlineMode: "0",
    flipTeamOrder: null,
    autoRecency: null,
    primaryScore: "winloss",
    anonymousPublic: 0,
    affLabel: "Aff",
    negLabel: "Neg",
    opponentId: 2,
    opponentCode: "NegB",
    ...overrides,
  };
}

describe("entryRecords aggregation", () => {
  beforeEach(() => {
    executeQueue.length = 0;
  });

  it("returns 401 when anonymous public hides results", async () => {
    executeQueue.push({ rows: [debateRow({ anonymousPublic: 1 })] });
    expect(await entryRecords(1, 1, {})).toBe(401);
  });

  it("returns 401 when there are no rows", async () => {
    executeQueue.push({ rows: [] });
    expect(await entryRecords(1, 1, {})).toBe(401);
  });

  it("builds a debate record with wins, points, and room metadata", async () => {
    executeQueue.push({
      rows: [
        debateRow(),
        debateRow({
          scoreId: 61,
          scoreTag: "point",
          scoreValue: 28.5,
          studentId: 11,
        }),
        debateRow({
          scoreId: 62,
          scoreTag: "refute",
          scoreValue: 0.5,
          studentId: 11,
          postSecondary: 3,
        }),
        debateRow({
          roundName: "2",
          roundId: 21,
          roundLabel: null,
          scoreTag: "winloss",
          scoreValue: 0,
          bye: 0,
          sectionBye: 0,
          forfeit: 0,
          side: 2,
          AffLabel: "Aff",
          NegLabel: "Neg",
        }),
      ],
    });

    const records = (await entryRecords(1, 1, { isCoach: true })) as Record<string, any>;
    expect(records.code).toBe("AffA");
    expect(records.Event.type).toBe("debate");
    expect(records.Students[11].first).toBe("Ada");
    expect(records.Rounds["1"].Results[40].winloss).toBe("W");
    expect(records.Rounds["1"].Room.name).toBe("A1");
    expect(records.Rounds["1"].Opponent.code).toBe("NegB");
    expect(records.Rounds["1"].Judges[40].paradigm).toBe(99);
    expect(records.Rounds["2"].side).toBe(2);
  });

  it("handles bye / forfeit and speech secondary scores", async () => {
    executeQueue.push({
      rows: [
        debateRow({
          eventType: "congress",
          primaryScore: null,
          scoreTag: "rank",
          scoreValue: 2,
          sectionBye: 1,
          postPrimary: 3,
        }),
        debateRow({
          eventType: "congress",
          primaryScore: null,
          scoreTag: "speech",
          scoreValue: 5,
          postSecondary: 3,
          judgeId: 40,
        }),
        debateRow({
          eventType: "congress",
          primaryScore: null,
          scoreTag: "speech",
          scoreValue: 6,
          postSecondary: 3,
          judgeId: 40,
        }),
      ],
    });
    const records = (await entryRecords(1, 1, { isEntry: true })) as Record<string, any>;
    expect(records.Rounds["1"].bye).toBe(true);
    expect(records.Rounds["1"].Results[40].speechPoints).toContain("5");
    expect(records.Rounds["1"].Results[40].speechCount).toBe(2);
  });

  it("maps mock trial side labels and skips empty score rows", async () => {
    executeQueue.push({
      rows: [
        debateRow({
          eventType: "mock_trial",
          scoreTag: null,
          scoreValue: null,
          bye: 0,
          forfeit: 0,
        }),
        debateRow({
          eventType: "mock_trial",
          scoreTag: "winloss",
          scoreValue: 1,
          side: 1,
          affLabel: null,
          negLabel: null,
        }),
      ],
    });
    const records = (await entryRecords(1, 1, { inTournament: true })) as Record<string, any>;
    expect(records.sideLabel).toMatch(/Pros|Aff/i);
    expect(records.Event.scoreTags.winloss).toBe(true);
  });
});
