import { beforeEach, describe, expect, it } from "vite-plus/test";
import {
  adoptJudgeDecision,
  appendJudgeDecision,
  buildJudgeDecisionHistoryItems,
  buildJudgeDecisionsPanelView,
  deleteJudgeDecision,
  deleteJudgeDecisionsForRound,
  getJudgeDecision,
  listJudgeDecisions,
  listJudgeDecisionsForRound,
  MAX_JUDGE_DECISIONS_PER_ROUND,
  trimJudgeDecisionsToCap,
  type JudgeDecisionRecord,
} from "../src/state/judgeDecisions";

/** Convenience wrapper — most tests only care about the stamped record. */
function append(input: Omit<JudgeDecisionRecord, "id">): JudgeDecisionRecord {
  return appendJudgeDecision(input).record;
}

/** Minimal in-memory `localStorage` mock — this package's Vitest environment has no DOM by default here. */
class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  clear(): void {
    this.store.clear();
  }
}

const INPUT_A: Omit<JudgeDecisionRecord, "id"> = {
  roundId: "round-1",
  paradigmName: "Tech Over Truth Policymaker",
  sideNames: { primary: "Affirmative", secondary: "Negative" },
  result: {
    winner: "primary",
    keyVotingIssues: ["Dropped disadvantage"],
    rationale: "The negative dropped a key disadvantage.",
  },
  generatedAt: 1000,
};

const INPUT_B: Omit<JudgeDecisionRecord, "id"> = {
  roundId: "round-2",
  paradigmName: "Critique (K) Judge",
  sideNames: { primary: "Aff", secondary: "Neg" },
  result: {
    winner: "secondary",
    keyVotingIssues: ["Net benefits"],
    rationale: "The negative's counterplan solves better with less risk.",
  },
  generatedAt: 2000,
};

beforeEach(() => {
  (globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage();
});

describe("appendJudgeDecision", () => {
  it("assigns a fresh id and returns the stamped record", () => {
    const { record } = appendJudgeDecision(INPUT_A);
    expect(record.id).toBeTruthy();
    expect(record).toMatchObject(INPUT_A);
  });

  it("never overwrites an existing entry, even for the same roundId", () => {
    append(INPUT_A);
    append({ ...INPUT_A, generatedAt: 1500 });
    expect(listJudgeDecisions()).toHaveLength(2);
  });

  it("assigns distinct ids to two decisions requested back to back", () => {
    const first = append(INPUT_A);
    const second = append({ ...INPUT_A, generatedAt: 1500 });
    expect(first.id).not.toBe(second.id);
  });

  it("returns an empty trimmedIds while a round stays under the cap", () => {
    for (let i = 0; i < MAX_JUDGE_DECISIONS_PER_ROUND; i++) {
      const { trimmedIds } = appendJudgeDecision({ ...INPUT_A, generatedAt: i });
      expect(trimmedIds).toEqual([]);
    }
    expect(listJudgeDecisionsForRound("round-1")).toHaveLength(MAX_JUDGE_DECISIONS_PER_ROUND);
  });

  it("trims the oldest decision for a round once it exceeds MAX_JUDGE_DECISIONS_PER_ROUND", () => {
    const oldest = append({ ...INPUT_A, generatedAt: 0 });
    for (let i = 1; i < MAX_JUDGE_DECISIONS_PER_ROUND; i++) {
      append({ ...INPUT_A, generatedAt: i });
    }
    const { record: newest, trimmedIds } = appendJudgeDecision({
      ...INPUT_A,
      generatedAt: MAX_JUDGE_DECISIONS_PER_ROUND,
    });

    expect(trimmedIds).toEqual([oldest.id]);
    const forRound1 = listJudgeDecisionsForRound("round-1");
    expect(forRound1).toHaveLength(MAX_JUDGE_DECISIONS_PER_ROUND);
    expect(forRound1.map((d) => d.id)).not.toContain(oldest.id);
    expect(forRound1[0].id).toBe(newest.id);
  });

  it("leaves other rounds untouched when one round's cap is enforced", () => {
    for (let i = 0; i <= MAX_JUDGE_DECISIONS_PER_ROUND; i++) {
      append({ ...INPUT_A, generatedAt: i });
    }
    append(INPUT_B);

    expect(listJudgeDecisionsForRound("round-2")).toHaveLength(1);
  });
});

describe("trimJudgeDecisionsToCap", () => {
  /** Adopts `count` decisions for a round with ids `<prefix>-0…` and `generatedAt` = `start + i`. */
  function adoptMany(roundId: string, prefix: string, count: number, start = 0): void {
    for (let i = 0; i < count; i++) {
      adoptJudgeDecision({ ...INPUT_A, roundId, id: `${prefix}-${i}`, generatedAt: start + i });
    }
  }

  it("returns nothing and leaves storage alone while every round is within the cap", () => {
    adoptMany("round-1", "a", MAX_JUDGE_DECISIONS_PER_ROUND);
    const before = localStorage.getItem("judgeDecisions");
    expect(trimJudgeDecisionsToCap()).toEqual([]);
    expect(localStorage.getItem("judgeDecisions")).toBe(before);
  });

  it("keeps each round's newest decisions and returns the trimmed ids oldest-first", () => {
    // Two devices' worth of adopted decisions for one round: 25 in all.
    adoptMany("round-1", "device-a", 15, 0);
    adoptMany("round-1", "device-b", 10, 100);

    const trimmed = trimJudgeDecisionsToCap();
    expect(trimmed).toEqual(["device-a-0", "device-a-1", "device-a-2", "device-a-3", "device-a-4"]);
    const kept = listJudgeDecisionsForRound("round-1");
    expect(kept).toHaveLength(MAX_JUDGE_DECISIONS_PER_ROUND);
    expect(kept[0].id).toBe("device-b-9");
    expect(kept.map((d) => d.id)).not.toContain("device-a-4");
  });

  it("trims each over-cap round on its own and leaves the others alone", () => {
    adoptMany("round-1", "r1", MAX_JUDGE_DECISIONS_PER_ROUND + 2);
    adoptMany("round-2", "r2", MAX_JUDGE_DECISIONS_PER_ROUND + 1);
    adoptMany("round-3", "r3", 3);

    expect(trimJudgeDecisionsToCap().sort()).toEqual(["r1-0", "r1-1", "r2-0"]);
    expect(listJudgeDecisionsForRound("round-1")).toHaveLength(MAX_JUDGE_DECISIONS_PER_ROUND);
    expect(listJudgeDecisionsForRound("round-2")).toHaveLength(MAX_JUDGE_DECISIONS_PER_ROUND);
    expect(listJudgeDecisionsForRound("round-3")).toHaveLength(3);
  });

  it("breaks ties on generatedAt by id, so every device trims the same decisions", () => {
    for (let i = 0; i <= MAX_JUDGE_DECISIONS_PER_ROUND; i++) {
      // Adopted in reverse id order, all at the same instant.
      const id = `same-${String(MAX_JUDGE_DECISIONS_PER_ROUND - i).padStart(2, "0")}`;
      adoptJudgeDecision({ ...INPUT_A, id, generatedAt: 5000 });
    }
    expect(trimJudgeDecisionsToCap()).toEqual([`same-${MAX_JUDGE_DECISIONS_PER_ROUND}`]);
  });
});

describe("listJudgeDecisions", () => {
  it("returns an empty list when nothing is stored", () => {
    expect(listJudgeDecisions()).toEqual([]);
  });

  it("returns an empty list when the stored value is corrupt JSON", () => {
    localStorage.setItem("judgeDecisions", "{not json");
    expect(listJudgeDecisions()).toEqual([]);
  });

  it("returns an empty list when the stored value isn't an array", () => {
    localStorage.setItem("judgeDecisions", JSON.stringify({ not: "an array" }));
    expect(listJudgeDecisions()).toEqual([]);
  });

  it("lists every appended judge decision", () => {
    append(INPUT_A);
    append(INPUT_B);
    expect(listJudgeDecisions()).toHaveLength(2);
  });
});

describe("getJudgeDecision", () => {
  it("returns undefined when no decision is stored with that id", () => {
    expect(getJudgeDecision("does-not-exist")).toBeUndefined();
  });

  it("returns the stored decision by its own id", () => {
    const record = append(INPUT_A);
    expect(getJudgeDecision(record.id)).toEqual(record);
  });
});

describe("listJudgeDecisionsForRound", () => {
  it("returns only the given round's decisions, newest-first", () => {
    append(INPUT_A);
    const older = append({ ...INPUT_A, generatedAt: 500 });
    const newer = append({ ...INPUT_A, generatedAt: 5000 });
    append(INPUT_B);

    const forRound1 = listJudgeDecisionsForRound("round-1");
    expect(forRound1).toHaveLength(3);
    expect(forRound1[0].id).toBe(newer.id);
    expect(forRound1.at(-1)!.id).toBe(older.id);
  });

  it("returns an empty list for a round with no history", () => {
    append(INPUT_A);
    expect(listJudgeDecisionsForRound("round-does-not-exist")).toEqual([]);
  });
});

describe("adoptJudgeDecision", () => {
  it("inserts a record with a new id", () => {
    const remote: JudgeDecisionRecord = { ...INPUT_A, id: "decision-remote-1" };
    adoptJudgeDecision(remote);
    expect(listJudgeDecisions()).toEqual([remote]);
  });

  it("overwrites an existing record with the same id, rather than duplicating", () => {
    const remote: JudgeDecisionRecord = { ...INPUT_A, id: "decision-remote-1" };
    adoptJudgeDecision(remote);
    const updated: JudgeDecisionRecord = { ...remote, result: { ...remote.result, winner: "secondary" } };
    adoptJudgeDecision(updated);
    expect(listJudgeDecisions()).toEqual([updated]);
  });
});

describe("deleteJudgeDecision", () => {
  it("removes a single decision by its own id, leaving other decisions for the same round", () => {
    const first = append(INPUT_A);
    const second = append({ ...INPUT_A, generatedAt: 1500 });
    deleteJudgeDecision(first.id);
    expect(listJudgeDecisions()).toEqual([second]);
  });

  it("is a no-op when no decision has that id", () => {
    const record = append(INPUT_A);
    deleteJudgeDecision("does-not-exist");
    expect(listJudgeDecisions()).toEqual([record]);
  });
});

describe("deleteJudgeDecisionsForRound", () => {
  it("removes every decision for the given round, leaving other rounds untouched", () => {
    append(INPUT_A);
    append({ ...INPUT_A, generatedAt: 1500 });
    const other = append(INPUT_B);

    deleteJudgeDecisionsForRound("round-1");

    expect(listJudgeDecisions()).toEqual([other]);
    expect(listJudgeDecisionsForRound("round-1")).toEqual([]);
  });

  it("returns the removed ids newest-first", () => {
    const older = append(INPUT_A);
    const newer = append({ ...INPUT_A, generatedAt: 9000 });

    const removedIds = deleteJudgeDecisionsForRound("round-1");

    expect(removedIds).toEqual([newer.id, older.id]);
  });

  it("returns an empty array and is a no-op for a round with no history", () => {
    const record = append(INPUT_A);
    const removedIds = deleteJudgeDecisionsForRound("round-does-not-exist");
    expect(removedIds).toEqual([]);
    expect(listJudgeDecisions()).toEqual([record]);
  });
});

describe("buildJudgeDecisionHistoryItems — rubric agreement", () => {
  it("computes a rubric agreement breakdown when every batch member resolves to a known built-in paradigm", () => {
    const flow = append({
      ...INPUT_A,
      paradigmName: "Tech Over Truth Policymaker",
      batchId: "panel-1",
      result: { winner: "primary", keyVotingIssues: ["Dropped disadvantage"], rationale: "Clean drop." },
    });
    const policymaker = append({
      ...INPUT_A,
      paradigmName: "Critique (K) Judge",
      batchId: "panel-1",
      result: { winner: "primary", keyVotingIssues: ["Net benefits favor the plan"], rationale: "Solvency held." },
    });

    const [item] = buildJudgeDecisionHistoryItems([flow, policymaker]);
    expect(item!.kind).toBe("panel");
    if (item!.kind !== "panel") throw new Error("expected a panel item");

    expect(item.rubricAgreement).not.toBeNull();
    const names = item.rubricAgreement!.perParadigm.map((p) => p.paradigmName).sort();
    expect(names).toEqual(["Critique (K) Judge", "Tech Over Truth Policymaker"]);
    expect(item.rubricAgreement!.totalCriteria).toBe(8); // 4 voting priorities per built-in paradigm
    expect(item.rubricAgreement!.totalAddressed).toBeGreaterThanOrEqual(0);
    expect(item.rubricAgreement!.totalAddressed).toBeLessThanOrEqual(item.rubricAgreement!.totalCriteria);
    expect(item.rubricAgreement!.agreementRate).toBe(
      item.rubricAgreement!.totalAddressed / item.rubricAgreement!.totalCriteria,
    );
  });

  it("is null when fewer than 2 batch members resolve to a known paradigm by name", () => {
    const flow = append({ ...INPUT_A, paradigmName: "Tech Over Truth Policymaker", batchId: "panel-2" });
    const unknown = append({ ...INPUT_A, paradigmName: "Some renamed paradigm", batchId: "panel-2" });

    const [item] = buildJudgeDecisionHistoryItems([flow, unknown]);
    expect(item!.kind).toBe("panel");
    if (item!.kind !== "panel") throw new Error("expected a panel item");
    expect(item.rubricAgreement).toBeNull();
  });

  it("leaves a lone single decision's rubricAgreement absent (not a panel item at all)", () => {
    const lone = append({ ...INPUT_A, paradigmName: "Tech Over Truth Policymaker" });
    const [item] = buildJudgeDecisionHistoryItems([lone]);
    expect(item!.kind).toBe("single");
  });
});

describe("buildJudgeDecisionsPanelView", () => {
  it("groups decisions by roundId, sorted by roundId", () => {
    append(INPUT_B);
    append(INPUT_A);
    const groups = buildJudgeDecisionsPanelView();
    expect(groups.map((g) => g.roundId)).toEqual(["round-1", "round-2"]);
  });

  it("sorts each round's decisions newest-first", () => {
    const older = append({ ...INPUT_A, generatedAt: 100 });
    const newer = append({ ...INPUT_A, generatedAt: 9000 });
    const [group] = buildJudgeDecisionsPanelView();
    expect(group.decisions.map((d) => d.id)).toEqual([newer.id, older.id]);
  });
});
