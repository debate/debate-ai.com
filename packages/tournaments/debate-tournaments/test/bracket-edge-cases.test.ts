import { describe, expect, it } from "vite-plus/test";
import { ballotScore, buildBracket, entryOrder, isElimRound, roundDisplayLabel } from "../src/ui/bracket";
import type { RoundSchematic } from "../src/ui/client";

interface E {
  id: number;
  side?: number | string | null;
  speakerorder?: number;
  win?: string;
  point?: number;
  rank?: number;
  name?: string | null;
  school?: string | null;
}

function section(id: number, entries: E[], extra: Record<string, unknown> = {}, judges: number[] = [900]) {
  return {
    id,
    letter: extra.letter ?? null,
    bye: extra.bye ?? false,
    Room: extra.room ? { name: extra.room } : null,
    Judges: Object.fromEntries(judges.map((j) => [String(j), { id: j, first: "J", last: String(j) }])),
    Entries: Object.fromEntries(
      entries.map((e) => [
        String(e.id),
        {
          id: e.id,
          code: `C${e.id}`,
          name: e.name ?? null,
          schoolName: e.school ?? null,
          side: e.side ?? null,
          speakerorder: e.speakerorder,
          Ballots: e.win === undefined ? {} : Object.fromEntries(judges.map((j) => [String(j), { winloss: e.win, point: e.point, rank: e.rank }])),
        },
      ]),
    ),
  };
}

function round(name: number, sections: ReturnType<typeof section>[], label: string | null = null): RoundSchematic {
  return { id: name * 10, name, label, Sections: Object.fromEntries(sections.map((s) => [String(s.id), s])) } as unknown as RoundSchematic;
}

describe("round names", () => {
  it("recognises elim round types case-insensitively and rejects the rest", () => {
    expect(isElimRound("Elim")).toBe(true);
    expect(isElimRound("FINAL")).toBe(true);
    expect(isElimRound("prelim")).toBe(false);
    expect(isElimRound(null)).toBe(false);
    expect(isElimRound(undefined)).toBe(false);
  });

  it.each([
    ["Grand Finals", "Final"],
    ["f", "Final"],
    ["Semi-Finals", "Semis"],
    ["QF", "Quarters"],
    ["Qtrs", "Quarters"],
    ["Octofinals", "Octas"],
    ["Double Octas", "Doubles"],
    ["Triple Octas", "Triples"],
    ["Round 4", "Round 4"],
  ])("labels %s as %s", (label, shown) => {
    expect(roundDisplayLabel(label, 3)).toBe(shown);
  });

  it("falls back to the size of the round, then to R<n>", () => {
    expect(roundDisplayLabel(null, 9, 4)).toBe("Quarters");
    expect(roundDisplayLabel("  ", 9, 1)).toBe("Final");
    expect(roundDisplayLabel(undefined, 9, 3)).toBe("R9");
    expect(roundDisplayLabel(undefined, 2)).toBe("R2");
  });
});

describe("entryOrder", () => {
  it("puts aff first, neg second and everyone else by speaker order", () => {
    expect(entryOrder({ side: 1, speakerorder: 5 })).toBe(1);
    expect(entryOrder({ side: "Neg", speakerorder: 5 })).toBe(2);
    expect(entryOrder({ side: null as unknown as undefined, speakerorder: 4 })).toBe(4);
    expect(entryOrder({ side: null as unknown as undefined })).toBe(0);
  });
});

describe("buildBracket", () => {
  it("is empty without rounds that have sections", () => {
    expect(buildBracket([])).toEqual([]);
    expect(buildBracket([{ id: 1, name: 1, label: null, Sections: {} } as unknown as RoundSchematic])).toEqual([]);
  });

  it("decides a matchup by the ballots and scores it winner first", () => {
    const [col] = buildBracket([
      round(1, [section(1, [{ id: 1, side: 1, win: "Win", point: 28 }, { id: 2, side: 2, win: "Loss", rank: 2 }], { room: "Rm 3", letter: "A" })], "Final"),
    ]);
    const m = col.slots[0]!;
    expect(m).toMatchObject({ winnerId: 1, decidedBy: "ballots", room: "Rm 3", letter: "A", bye: false });
    expect(ballotScore(m)).toBe("1–0");
    expect(m.ballots[0].points.get(1)).toBe(28);
    expect(m.ballots[0].points.get(2)).toBe(2);
  });

  it("leaves a split decision undecided, and a tie on ballots has no score", () => {
    const [col] = buildBracket([
      round(1, [section(1, [{ id: 1, side: 1 }, { id: 2, side: 2 }], {}, [900, 901])]),
    ]);
    const m = col.slots[0]!;
    expect(m.winnerId).toBeNull();
    expect(ballotScore(m)).toBeNull();
  });

  it("falls back to who advanced when no ballots are posted", () => {
    const columns = buildBracket([
      round(1, [section(1, [{ id: 1 }, { id: 2 }]), section(2, [{ id: 3 }, { id: 4 }])], "Semis"),
      round(2, [section(3, [{ id: 1 }, { id: 3 }])], "Final"),
    ]);
    const [semis, final] = columns;
    expect(semis.slots.map((m) => m?.winnerId)).toEqual([1, 3]);
    expect(semis.slots.every((m) => m?.decidedBy === "advanced")).toBe(true);
    expect(final.slots[0]!.winnerId).toBeNull();
  });

  it("does not guess when both entries or neither advanced", () => {
    const columns = buildBracket([
      round(1, [section(1, [{ id: 1 }, { id: 2 }]), section(2, [{ id: 5 }, { id: 6 }])]),
      round(2, [section(3, [{ id: 1 }, { id: 2 }])]),
    ]);
    expect(columns[0].slots.map((m) => m?.winnerId ?? null)).toEqual([null, null, null]);
  });

  it("advances a lone bye entry", () => {
    const [col] = buildBracket([round(1, [section(1, [{ id: 7 }], { bye: true })])]);
    expect(col.slots[0]).toMatchObject({ winnerId: 7, decidedBy: "advanced", bye: true });
  });

  it("does not advance a lone entry in a non-bye section", () => {
    const [col] = buildBracket([round(1, [section(1, [{ id: 7 }])])]);
    expect(col.slots[0]!.winnerId).toBeNull();
  });

  it("trims names and schools, nulling blanks", () => {
    const [col] = buildBracket([round(1, [section(1, [{ id: 1, name: "  Ann  ", school: " ", side: 1 }])])]);
    expect(col.slots[0]!.entries[0]).toMatchObject({ name: "Ann", school: null, side: "aff" });
  });

  it("orders sections by letter, then by id, and sorts rounds by name", () => {
    const columns = buildBracket([
      round(2, [section(5, [{ id: 1 }], { letter: "B" }), section(4, [{ id: 2 }], { letter: "A" }), section(3, [{ id: 3 }], { letter: "A" })]),
      round(1, [section(9, [{ id: 4 }])]),
    ]);
    expect(columns.map((c) => c.roundName)).toEqual([1, 2]);
    expect(columns[1].slots.filter(Boolean).map((m) => m!.sectionId)).toEqual([3, 4, 5]);
  });

  it("lines earlier matchups up beside the one their winner reached, with empty slots for skipped rounds", () => {
    const columns = buildBracket([
      round(1, [section(1, [{ id: 1 }, { id: 2 }]), section(2, [{ id: 3 }, { id: 4 }]), section(7, [{ id: 8 }, { id: 9 }])]),
      round(2, [section(3, [{ id: 1 }, { id: 3 }]), section(4, [{ id: 10 }])]),
    ]);
    expect(columns[0].slots.map((m) => m?.sectionId ?? null)).toEqual([1, 2, null, null, 7]);
    expect(columns[1].slots.filter(Boolean).map((m) => m!.sectionId)).toEqual([3, 4]);
    expect(columns[1].slots).toHaveLength(Math.ceil(columns[0].slots.length / 2));
  });

  it("pads a later column so each column halves the one before it", () => {
    const columns = buildBracket([
      round(1, [1, 2, 3, 4].map((i) => section(i, [{ id: i * 10 }, { id: i * 10 + 1 }]))),
      round(2, [section(10, [{ id: 10 }, { id: 20 }])]),
    ]);
    expect(columns[1].slots).toHaveLength(2);
    expect(columns[1].slots[1]).toBeNull();
  });
});

describe("ballotScore", () => {
  it("is null unless the ballots decided it", () => {
    const [col] = buildBracket([round(1, [section(1, [{ id: 1 }], { bye: true })])]);
    expect(ballotScore(col.slots[0]!)).toBeNull();
  });

  it("is null when the recorded winner is not among the entries", () => {
    const [col] = buildBracket([round(1, [section(1, [{ id: 1, win: "Win" }, { id: 2, win: "Loss" }])])]);
    const m = { ...col.slots[0]!, winnerId: 99 };
    expect(ballotScore(m)).toBeNull();
  });
});
