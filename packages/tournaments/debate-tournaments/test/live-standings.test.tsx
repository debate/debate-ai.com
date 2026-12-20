// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vite-plus/test";
import { computeLiveStandings, movement, type RoundResults } from "../src/ui/live-standings";
import { LiveStandings, LiveStandingsView, tournamentIsRunning } from "../src/ui/pages/LiveStandings";
import { clientWith, click, render, settle, text, unmountAll } from "./helpers/dom";

afterEach(unmountAll);

const EVENT = { id: 1, name: "Varsity Policy", abbr: "VCX", type: "debate" };

type Pt = Record<string, number>;
/** One debate: aff vs neg, a winner per judge, and points per student per judge. */
function debate(
  id: number,
  aff: { id: number; code: string; speakers: [number, string][] },
  neg: { id: number; code: string; speakers: [number, string][] },
  judges: Array<{ winner: "aff" | "neg" | null; points?: Pt }>,
) {
  const entry = (side: "aff" | "neg", e: typeof aff) => ({
    id: e.id,
    code: e.code,
    side: side === "aff" ? "Aff" : "Neg",
    schoolName: `${e.code} School`,
    Speakers: Object.fromEntries(e.speakers.map(([sid, name]) => [String(sid), { id: sid, first: name, last: "" }])),
    Ballots: Object.fromEntries(
      judges.map((j, i) => {
        const ballot: Record<string, unknown> = {};
        if (j.winner) ballot.winloss = j.winner === side ? "W" : "L";
        if (j.points) {
          const speakers: Record<string, { point: number }> = {};
          let total = 0;
          for (const [sid] of e.speakers) {
            const p = j.points[String(sid)];
            if (p !== undefined) {
              speakers[String(sid)] = { point: p };
              total += p;
            }
          }
          ballot.Speakers = speakers;
          ballot.point = total;
        }
        return [String(100 + i), ballot];
      }),
    ),
  });
  return {
    id,
    letter: String(id),
    flight: null,
    Judges: Object.fromEntries(judges.map((_, i) => [String(100 + i), { first: "J", last: String(i) }])),
    Entries: { "1": entry("aff", aff), "2": entry("neg", neg) },
  };
}

const A = { id: 11, code: "Alpha AB", speakers: [[1, "Ann"], [2, "Ben"]] as [number, string][] };
const B = { id: 12, code: "Beta CD", speakers: [[3, "Cat"], [4, "Dan"]] as [number, string][] };
const C = { id: 13, code: "Gamma EF", speakers: [[5, "Eve"], [6, "Fay"]] as [number, string][] };
const D = { id: 14, code: "Delta GH", speakers: [[7, "Gus"], [8, "Hal"]] as [number, string][] };

const round = (name: number, sections: ReturnType<typeof debate>[], type = "prelim"): RoundResults =>
  ({ id: name, name, label: null, type, Event: EVENT, Sections: Object.fromEntries(sections.map((s) => [String(s.id), s])) }) as unknown as RoundResults;

const r1 = round(1, [
  debate(1, A, B, [{ winner: "aff", points: { 1: 29, 2: 28.5, 3: 28, 4: 28 } }]),
  debate(2, C, D, [{ winner: "neg", points: { 5: 28, 6: 28, 7: 29.5, 8: 28 } }]),
]);
const r2 = round(2, [
  debate(3, B, D, [{ winner: "aff", points: { 3: 29, 4: 29, 7: 28, 8: 28 } }]),
  // Panel of three: Alpha wins 2-1; points averaged across the panel.
  debate(4, A, C, [
    { winner: "aff", points: { 1: 29, 2: 29, 5: 28, 6: 28 } },
    { winner: "neg", points: { 1: 28, 2: 28, 5: 29, 6: 29 } },
    { winner: "aff", points: { 1: 30, 2: 29, 5: 28, 6: 28 } },
  ]),
]);

describe("computeLiveStandings", () => {
  it("seeds by wins, then ballots, then points", () => {
    const [event] = computeLiveStandings([r1, r2]);
    expect(event.eventAbbr).toBe("VCX");
    expect(event.roundsCounted).toBe(2);
    expect(event.teams.map((t) => [t.seed, t.code, `${t.wins}-${t.losses}`])).toEqual([
      [1, "Alpha AB", "2-0"],
      [2, "Beta CD", "1-1"],
      [3, "Delta GH", "1-1"],
      [4, "Gamma EF", "0-2"],
    ]);
    const alpha = event.teams[0];
    expect(alpha.ballotsWon).toBe(3);
    expect(alpha.ballotsLost).toBe(1);
    // R1 57.5 + R2 avg(58, 56, 59) = 57.67 → 115.17
    expect(alpha.totalPoints).toBeCloseTo(115.17, 2);
  });

  it("ranks speakers by points, averaging a panel's ballots for one round", () => {
    const [event] = computeLiveStandings([r1, r2]);
    expect(event.speakers[0]).toMatchObject({ name: "Ann", entryCode: "Alpha AB", roundsScored: 2 });
    expect(event.speakers[0].totalPoints).toBeCloseTo(58, 2);
    // Gus 29.5 + 28 = 57.5; Ben 28.5 + avg(29, 28, 29) = 57.17.
    expect(event.speakers.slice(1, 3).map((s) => s.name)).toEqual(["Gus", "Ben"]);
    expect(event.speakers.length).toBe(8);
  });

  it("tracks movement since the previous round", () => {
    const [event] = computeLiveStandings([r1, r2]);
    const delta = event.teams.find((t) => t.code === "Delta GH")!;
    // After round 1 Delta was 1-0 (tied with Alpha on points, behind on code) → seed 2, now 3.
    expect(delta.previousSeed).toBe(2);
    expect(movement(delta.seed, delta.previousSeed)).toBe("▼1");
    expect(event.teams.find((t) => t.code === "Beta CD")?.previousSeed).toBe(3);
    expect(movement(1, 2)).toBe("▲1");
    expect(movement(2, null)).toBe("");
  });

  it("counts a round that is only partly in and reports its progress", () => {
    const partial = round(3, [
      debate(5, A, D, [{ winner: "aff", points: { 1: 29, 2: 29, 7: 28, 8: 28 } }]),
      debate(6, B, C, [{ winner: null }]),
    ]);
    const [event] = computeLiveStandings([r1, r2, partial]);
    expect(event.latestRound).toEqual({ name: 3, label: "Round 3", ballotsIn: 1, ballotsExpected: 2 });
    expect(event.teams[0]).toMatchObject({ code: "Alpha AB", wins: 3 });
    expect(event.teams.find((t) => t.code === "Beta CD")?.roundsDecided).toBe(2);
  });

  it("gives a bye a win and ignores elim rounds", () => {
    const bye = round(3, [{ ...debate(7, A, B, []), bye: 1, Entries: { "1": { id: 13, code: "Gamma EF", Ballots: {} } } } as never]);
    const elim = round(9, [debate(8, A, B, [{ winner: "neg", points: { 1: 25, 2: 25, 3: 25, 4: 25 } }])], "elim");
    const [event] = computeLiveStandings([r1, r2, bye, elim]);
    expect(event.teams.find((t) => t.code === "Gamma EF")).toMatchObject({ wins: 1, losses: 2 });
    expect(event.teams.find((t) => t.code === "Alpha AB")).toMatchObject({ wins: 2, losses: 0 });
  });

  it("drops the best and worst round once four rounds are scored", () => {
    const rounds = [28, 29, 30, 27].map((p, i) => round(i + 1, [debate(i + 1, A, B, [{ winner: "aff", points: { 1: p, 2: 28, 3: 28, 4: 28 } }])]));
    const ann = computeLiveStandings(rounds)[0].speakers.find((s) => s.name === "Ann")!;
    expect(ann.totalPoints).toBe(114);
    expect(ann.highLowPoints).toBe(57);
    expect(ann.average).toBe(28.5);
  });

  it("uses the entry's own points for one-person events", () => {
    const ld = { ...EVENT, id: 2, abbr: "LD", name: "Lincoln Douglas" };
    const sec = {
      id: 1,
      letter: "1",
      flight: null,
      Judges: { "100": { first: "J", last: "0" } },
      Entries: {
        "1": { id: 21, code: "Kim", name: "Kim Lee", side: "Aff", Ballots: { "100": { winloss: "W", point: 29.3 } } },
        "2": { id: 22, code: "Ray", name: "Ray Diaz", side: "Neg", Ballots: { "100": { winloss: "L", point: 28.1 } } },
      },
    };
    const [event] = computeLiveStandings([{ id: 1, name: 1, label: null, type: "prelim", Event: ld, Sections: { "1": sec } } as unknown as RoundResults]);
    expect(event.speakers.map((s) => [s.name, s.totalPoints])).toEqual([
      ["Kim Lee", 29.3],
      ["Ray Diaz", 28.1],
    ]);
  });

  it("leaves out events with no ballots in", () => {
    expect(computeLiveStandings([round(1, [debate(1, A, B, [{ winner: null }])])])).toEqual([]);
  });
});

describe("tournamentIsRunning", () => {
  const start = "2026-12-19T14:00:00Z";
  const end = "2026-12-20T23:00:00Z";
  it("is true during the tournament and false well before or after", () => {
    expect(tournamentIsRunning(start, end, Date.parse("2026-12-20T08:00:00Z"))).toBe(true);
    expect(tournamentIsRunning(start, end, Date.parse("2026-12-18T08:00:00Z"))).toBe(false);
    expect(tournamentIsRunning(start, end, Date.parse("2026-12-22T08:00:00Z"))).toBe(false);
    expect(tournamentIsRunning(null, null)).toBe(true);
  });
});

describe("LiveStandingsView", () => {
  it("shows seeds and speakers for the picked event", async () => {
    const events = computeLiveStandings([r1, r2]);
    const ld = { ...events[0], eventId: 2, eventAbbr: "LD", eventName: "Lincoln Douglas", teams: events[0].teams.slice(0, 1) };
    const el = await render(<LiveStandingsView events={[events[0], ld]} running updatedAt={Date.now()} />);
    expect(text(el)).toContain("Live standings");
    expect(text(el)).toContain("through Round 2 (all debates in)");
    expect(el.querySelectorAll("[data-testid=seed-row]").length).toBe(4);
    expect(el.querySelectorAll("[data-testid=speaker-row]").length).toBe(8);
    await click([...el.querySelectorAll("[role=tab]")].find((b) => b.textContent === "LD")!);
    expect(el.querySelectorAll("[data-testid=seed-row]").length).toBe(1);
  });
});

describe("LiveStandings", () => {
  it("reads prelim rounds' results through the client and renders standings", async () => {
    const seen: string[] = [];
    const client = clientWith((path) => {
      seen.push(path);
      if (path.endsWith("/rest/tourns/5/rounds"))
        return [
          { id: 1, name: 1, type: "prelim", label: null, Event: EVENT },
          { id: 2, name: 2, type: "prelim", label: null, Event: EVENT },
          { id: 9, name: 9, type: "elim", label: "Octas", Event: EVENT },
        ];
      if (path.endsWith("/VCX/1/results")) return r1;
      if (path.endsWith("/VCX/2/results")) return new Response("{}", { status: 404 });
      return {};
    });
    const { tournamentHrefs } = await import("../src/routes");
    const { defaultLink } = await import("../src/ui/shared");
    const el = await render(<LiveStandings tournId={5} start="2000-01-01" end="2000-01-02" />, {
      client,
      hrefs: tournamentHrefs("/tournament", client.slugOf),
      Link: defaultLink,
    });
    await settle();
    expect(seen.some((p) => p.includes("/VCX/9/"))).toBe(false);
    expect(text(el)).toContain("Prelim standings");
    expect(text(el)).toContain("through Round 1");
    expect(el.querySelectorAll("[data-testid=seed-row]").length).toBe(4);
  });
});
