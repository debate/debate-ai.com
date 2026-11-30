import { describe, expect, it } from "vitest";
import { pickResultSets, topFormatEvents, topFormatLabel, topFormatOf, TOP_FORMATS } from "../src/ui/top-formats";

type Set = { id: number; tag?: string | null; label?: string | null; createdAt?: string | null };
const set = (id: number, tag: string | null, label: string | null, createdAt: string | null = null) => ({ id, tag, label, createdAt }) as unknown as Set;

describe("topFormatOf", () => {
  it.each([
    [{ name: "Public Forum" }, "pf"],
    [{ abbr: "VPF" }, "pf"],
    [{ name: "Lincoln-Douglas" }, "ld"],
    [{ abbr: "OPLD" }, "ld"],
    [{ name: "Policy Debate" }, "policy"],
    [{ abbr: "JVCX" }, "policy"],
    [{ name: "NDT Open" }, "college-policy"],
    [{ abbr: "CEDA" }, "college-policy"],
    [{ name: "Collegiate Policy" }, "college-policy"],
    [{ abbr: "College CX" }, "college-policy"],
    [{ name: "Collegiate LD" }, "ld"],
    [{ name: "Congress" }, null],
    [{ abbr: "PFX" }, null],
    [{}, null],
    [{ abbr: null, name: null }, null],
  ])("classifies %j as %s", (event, format) => {
    expect(topFormatOf(event)).toBe(format);
  });

  it("labels each format", () => {
    expect(TOP_FORMATS.map((f) => topFormatLabel(f.id))).toEqual(["PF", "LD", "Policy", "College Policy"]);
  });
});

describe("topFormatEvents", () => {
  const event = (name: string, abbr: string, sets: Set[]) => ({ id: 1, name, abbr, ResultSets: sets }) as never;

  it("keeps only top-format events with published sets, in format then name order", () => {
    const rows = topFormatEvents({
      a: event("Varsity LD", "VLD", [set(1, "final", "Final Places")]),
      b: event("Zeta PF", "ZPF", [set(2, "final", "Final")]),
      c: event("Alpha PF", "APF", [set(3, "final", "Final")]),
      d: event("Policy", "CX", []),
      e: event("Congress", "HSE", [set(4, "final", "Final")]),
      f: null as never,
      g: { id: 2, name: "No sets", abbr: "PF" } as never,
    });
    expect(rows.map((r) => [r.format, r.event.name])).toEqual([
      ["pf", "Alpha PF"],
      ["pf", "Zeta PF"],
      ["ld", "Varsity LD"],
    ]);
  });

  it("is empty for a missing index", () => {
    expect(topFormatEvents(null)).toEqual([]);
    expect(topFormatEvents(undefined)).toEqual([]);
  });
});

describe("pickResultSets", () => {
  it("is all null for no sets", () => {
    expect(pickResultSets([])).toEqual({ finals: null, bracket: null, speakers: null });
  });

  it("picks the newest final set, with ids breaking ties", () => {
    const picked = pickResultSets([
      set(1, "final", "Final Places", "2026-01-01"),
      set(2, "final", "Final Places", "2026-02-01"),
      set(3, "final", "Final Places", "2026-02-01"),
      set(4, "final", "Final Places", null),
    ]);
    expect(picked.finals!.id).toBe(3);
  });

  it("recognises a final-places label without the final tag", () => {
    expect(pickResultSets([set(1, "other", "Final Places")]).finals!.id).toBe(1);
  });

  it("falls back to any final or place set that is not preliminary, bid or seed", () => {
    expect(pickResultSets([set(1, "x", "Prelim Place"), set(2, "x", "Bid Places"), set(3, "x", "Seed"), set(4, "x", "Overall Places")]).finals!.id).toBe(4);
    expect(pickResultSets([set(1, "x", "Prelim Place")]).finals).toBeNull();
    expect(pickResultSets([set(1, null, null)]).finals).toBeNull();
  });

  it("separates bracket and speaker sets from the finals", () => {
    const picked = pickResultSets([
      set(1, "bracket", "Bracket"),
      set(2, "x", "Elim bracket", "2026-01-01"),
      set(3, "spkr", "Speaker Awards"),
      set(4, "final", "Final Places"),
    ]);
    expect(picked.bracket!.id).toBe(2);
    expect(picked.speakers!.id).toBe(3);
    expect(picked.finals!.id).toBe(4);
  });
});
