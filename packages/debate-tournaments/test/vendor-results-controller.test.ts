/**
 * Unit-covers getRoundResults aggregation with a stubbed kysely sql queue.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const executeQueue: Array<{ rows: unknown[] }> = [];

vi.mock("kysely", () => {
  const sql = Object.assign(
    (..._args: unknown[]) => ({
      execute: async () => executeQueue.shift() ?? { rows: [] },
    }),
    {
      // resultsController builds `finderQuery` via nested sql`` then embeds it
      // in the outer tagged template — treat fragments as no-ops.
    },
  );
  return { sql };
});

vi.mock("../vendor/tabroom-build/indexcards/api/data/database.js", () => ({ db: {} }));

import { getRoundResults } from "../vendor/tabroom-build/indexcards/api/controllers/pages/invite/resultsController.js";

function ballotRow(overrides: Record<string, unknown> = {}) {
  return {
    roundId: 20,
    roundName: "1",
    roundLabel: "Round 1",
    roundFlighted: 1,
    eventAbbr: "LD",
    eventName: "Varsity LD",
    eventType: "debate",
    eventId: 10,
    maxEntrySize: 2,
    affLabel: "Aff",
    negLabel: "Neg",
    publishResults: "all",
    postPrimary: 3,
    postSecondary: 3,
    sectionId: 50,
    sectionLetter: "A",
    sectionBye: 0,
    flight: 1,
    sectionPublished: 1,
    ballotId: 100,
    ballotBye: 0,
    ballotForfeit: 0,
    side: 1,
    speakerorder: 1,
    judgeChair: 1,
    judgeId: 40,
    judgeFirst: "Pat",
    judgeLast: "Judge",
    entryId: 1,
    entryCode: "AffA",
    entryName: "Ada",
    schoolId: 7,
    schoolName: "Central",
    ...overrides,
  };
}

function scoreRow(overrides: Record<string, unknown> = {}) {
  return {
    sectionId: 50,
    tag: "winloss",
    value: 1,
    speech: null,
    entryId: 1,
    judgeId: 40,
    ballotId: 100,
    ballotBye: 0,
    ballotForfeit: 0,
    side: 1,
    speakerorder: 1,
    studentId: 11,
    studentFirst: "Ada",
    studentLast: "Aff",
    ...overrides,
  };
}

function mockRes() {
  return {
    statusCode: 0,
    body: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    type() {
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
  };
}

describe("getRoundResults", () => {
  beforeEach(() => {
    executeQueue.length = 0;
  });

  it("404s when no public ballots match", async () => {
    executeQueue.push({ rows: [] });
    const res = mockRes();
    await getRoundResults({ params: { roundId: 1 } } as never, res as never);
    expect(res.statusCode).toBe(404);
  });

  it("assembles debate sections, judges, and win/loss + point scores", async () => {
    executeQueue.push({
      rows: [
        ballotRow(),
        ballotRow({
          entryId: 2,
          entryCode: "NegB",
          side: 2,
          ballotId: 101,
          speakerorder: 2,
        }),
      ],
    });
    executeQueue.push({
      rows: [
        scoreRow(),
        scoreRow({ tag: "point", value: 28, studentId: 11 }),
        scoreRow({ tag: "refute", value: 0.5, studentId: 11 }),
        scoreRow({ tag: "speech", value: 3, studentId: 11 }),
        scoreRow({
          entryId: 2,
          side: 2,
          ballotId: 101,
          tag: "winloss",
          value: 0,
          studentId: 12,
          studentFirst: "Ned",
          studentLast: "Neg",
        }),
      ],
    });

    const res = mockRes();
    await getRoundResults({ params: { roundId: 20 } } as never, res as never);
    expect(res.statusCode).toBe(200);
    const round = res.body as Record<string, any>;
    expect(round.postPrimary).toBe(true);
    expect(round.Event.Settings.affLabel).toBe("Aff");
    expect(Object.keys(round.Sections)).toContain("50");
    const section = round.Sections["50"];
    expect(section.Judges[40].last).toBe("Judge");
    expect(section.Entries[1].side).toBe("Aff");
    expect(section.Entries[1].Ballots[40].winloss).toBe("W");
    expect(section.Entries[1].Ballots[40].point).toBeGreaterThan(0);
    expect(section.Entries[1].Speakers[11].first).toBe("Ada");
  });

  it("posts ranks for speech events and bye labels", async () => {
    executeQueue.push({
      rows: [
        ballotRow({
          eventType: "speech",
          postPrimary: 3,
          postSecondary: 0,
          publishResults: 1,
          sectionPublished: 1,
          ballotBye: 1,
          maxEntrySize: 1,
        }),
      ],
    });
    executeQueue.push({
      rows: [scoreRow({ tag: "rank", value: 2, studentId: null }), scoreRow({ tag: "point", value: 90, studentId: null })],
    });
    const res = mockRes();
    await getRoundResults(
      { params: { tournId: 1, eventAbbr: "OO", roundName: "1" } } as never,
      res as never,
    );
    expect(res.statusCode).toBe(200);
    const round = res.body as Record<string, any>;
    expect(round.Event.Settings.primaryScore).toBe("rank");
  });
});
