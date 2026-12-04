/**
 * Aggregation coverage for vendored judgeRecord with a stubbed SQL result set.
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

import { judgeRecord } from "../vendor/tabroom-build/indexcards/api/services/results/judgeRecords.js";

describe("judgeRecord", () => {
  beforeEach(() => {
    executeQueue.length = 0;
  });

  it("groups ballots by panel and labels the panel / personal vote", async () => {
    executeQueue.push({
      rows: [
        {
          ballot_id: 1,
          ballot_side: 1,
          event_abbr: "LD",
          vote_win: 1,
          panel_id: 50,
          entry_code: "AffA",
          tourn_id: 9,
          tourn_name: "Yale",
          round_date: "2030-02-01T00:00:00.000Z",
          round_label: "Round 1",
          round_name: "1",
          aff_label: "Aff",
          neg_label: "Neg",
          aff_wins: 2,
          neg_wins: 1,
        },
        {
          ballot_id: 2,
          ballot_side: 2,
          event_abbr: "LD",
          vote_win: 0,
          panel_id: 50,
          entry_code: "NegB",
          tourn_id: 9,
          tourn_name: "Yale",
          round_date: "2030-02-01T00:00:00.000Z",
          round_label: "Round 1",
          round_name: "1",
          aff_label: "Aff",
          neg_label: "Neg",
          aff_wins: 2,
          neg_wins: 1,
        },
        {
          ballot_id: 3,
          ballot_side: 1,
          event_abbr: "PF",
          vote_win: 0,
          panel_id: 51,
          entry_code: "ProX",
          tourn_id: 9,
          tourn_name: "Yale",
          round_date: "not-a-date",
          round_label: null,
          round_name: "2",
          aff_label: null,
          neg_label: null,
          aff_wins: 1,
          neg_wins: 1,
        },
        {
          ballot_id: 4,
          ballot_side: 2,
          event_abbr: "PF",
          vote_win: 1,
          panel_id: 51,
          entry_code: "ConY",
          tourn_id: 9,
          tourn_name: "Yale",
          round_date: null,
          round_label: null,
          round_name: "2",
          aff_label: null,
          neg_label: null,
          aff_wins: 1,
          neg_wins: 1,
        },
        {
          ballot_id: 5,
          ballot_side: 2,
          event_abbr: "PF",
          vote_win: 1,
          panel_id: 52,
          entry_code: "ConZ",
          tourn_id: 9,
          tourn_name: "Yale",
          round_date: "2030-03-01",
          round_label: "Finals",
          round_name: "6",
          aff_label: "Pro",
          neg_label: "Con",
          aff_wins: 0,
          neg_wins: 3,
        },
      ],
    });

    const records = await judgeRecord(99);
    expect(records).toHaveLength(3);
    expect(records[0]).toMatchObject({
      affTeam: "AffA",
      negTeam: "NegB",
      vote: "Aff",
      panelVote: "Aff",
      record: "2-1",
    });
    expect(records[1].panelVote).toBe("Tie");
    expect(records[1].vote).toBe("Neg");
    expect(records[1].roundLabel).toBe("R2");
    expect(records[2].panelVote).toBe("Con");
  });

  it("returns an empty list when the person has no published ballots", async () => {
    executeQueue.push({ rows: [] });
    expect(await judgeRecord(1)).toEqual([]);
  });
});
