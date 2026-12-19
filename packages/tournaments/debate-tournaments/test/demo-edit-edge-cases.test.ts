import { beforeAll, describe, expect, it } from "vite-plus/test";
import { applyTabroomSchema, createSqliteD1 } from "./helpers/sqlite-d1";
import { createTournamentsHandler } from "../src/api/handler";
import { DEMO_TOURN_ID } from "../src/host/demo-account";

const d1 = createSqliteD1();
const handler = createTournamentsHandler({
  basePath: "/api/tabroom",
  getDb: () => d1,
  getUser: (req) => (req.headers.get("x-user") ? { email: req.headers.get("x-user") } : null),
});

async function call(path: string, init: RequestInit & { user?: string } = {}) {
  const headers = new Headers(init.headers);
  if (init.user) headers.set("x-user", init.user);
  const res = await handler(new Request(`https://debate-ai.test/api/tabroom${path}`, { ...init, headers }));
  return { status: res.status, body: (await res.json()) as any };
}
const post = (path: string, body?: unknown) =>
  call(path, { method: "POST", headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const edit = (body: unknown) => post("/host/demo/edit", body);
const admin = async () => (await call(`/host/tourns/${DEMO_TOURN_ID}/admin`)).body;
const sections = async (roundId: number) => (await call(`/host/demo/rounds/${roundId}/sections`)).body.sections as any[];

beforeAll(async () => {
  applyTabroomSchema(d1);
  await post("/host/demo");
});

describe("demo entry edits", () => {
  it("maps each status onto the right flags", async () => {
    const entry = (await admin()).entries[0];
    for (const status of ["waitlist", "unconfirmed", "active", "dropped"] as const) {
      expect((await edit({ kind: "entry", id: entry.id, status })).status).toBe(200);
      expect((await admin()).entries.find((e: any) => e.id === entry.id).status).toBe(status);
    }
  });

  it("changes only the named fields, and an edit naming none writes nothing", async () => {
    const before = (await admin()).entries[1];
    expect((await edit({ kind: "entry", id: before.id })).status).toBe(200);
    expect((await edit({ kind: "entry", id: before.id, code: "ZZ9" })).status).toBe(200);
    const after = (await admin()).entries.find((e: any) => e.id === before.id);
    expect(after).toMatchObject({ code: "ZZ9", name: before.name, status: before.status });
  });
});

describe("demo judge, round and result set edits", () => {
  it("accepts empty edits and partial ones", async () => {
    const state = await admin();
    const judge = state.judges[1];
    const round = state.rounds[1];
    const set = state.resultSets[1];
    expect((await edit({ kind: "judge", id: judge.id })).status).toBe(200);
    expect((await edit({ kind: "judge", id: judge.id, code: "J77", last: "Renamed" })).status).toBe(200);
    expect((await edit({ kind: "round", id: round.id })).status).toBe(200);
    expect((await edit({ kind: "round", id: round.id, resultsPosted: true })).status).toBe(200);
    expect((await edit({ kind: "resultSet", id: set.id })).status).toBe(200);
    expect((await edit({ kind: "resultSet", id: set.id, label: "Relabelled" })).status).toBe(200);
    const after = await admin();
    expect(after.judges.find((j: any) => j.id === judge.id)).toMatchObject({ last: "Renamed", first: judge.first });
    expect(after.rounds.find((r: any) => r.id === round.id).resultsPosted).toBe(true);
    expect(after.resultSets.find((s: any) => s.id === set.id).label).toBe("Relabelled");
  });

  it("refuses ids that are not the demo's", async () => {
    for (const kind of ["entry", "judge", "round", "resultSet", "section"]) {
      expect((await edit({ kind, id: 987654321 })).status).toBe(404);
    }
    expect((await call("/host/demo/rounds/987654321/sections")).status).toBe(404);
  });
});

describe("demo section edits", () => {
  const findRound = async (abbr: string) => (await admin()).rounds.find((r: any) => r.eventAbbr === abbr);

  it("swaps every ballot's judge when no judge to replace is named", async () => {
    const round = await findRound("VPF");
    const section = (await sections(round.id)).find((s: any) => s.judges.length > 0);
    const replacement = (await admin()).judges.find((j: any) => !section.judges.some((s: any) => s.id === j.id));
    expect((await edit({ kind: "section", id: section.id, judgeId: replacement.id })).status).toBe(200);
    const updated = (await sections(round.id)).find((s: any) => s.id === section.id);
    expect(updated.judges.map((j: any) => j.id)).toEqual([replacement.id]);
  });

  it("refuses a replacement judge that is not the demo's", async () => {
    const round = await findRound("VPF");
    const section = (await sections(round.id))[0];
    expect((await edit({ kind: "section", id: section.id, judgeId: 987654321 })).status).toBe(404);
  });

  it("refuses a winner who is not in the section", async () => {
    const round = await findRound("VPF");
    const [first, second] = (await sections(round.id)).filter((s: any) => s.entries.length === 2);
    const stranger = second.entries[0].id;
    const res = await edit({ kind: "section", id: first.id, winnerEntryId: stranger });
    expect(res.status).toBe(404);
    expect(res.body.detail ?? res.body.message ?? JSON.stringify(res.body)).toMatch(/not in this section/);
  });

  it("scores a section nobody has judged yet, then rescores it", async () => {
    const round = await findRound("VCX");
    const section = (await sections(round.id)).find((s: any) => s.entries.length === 2);
    d1.raw
      .prepare("DELETE FROM score WHERE tag = 'winloss' AND ballot IN (SELECT id FROM ballot WHERE panel = ?)")
      .run(section.id);
    const unscored = (await sections(round.id)).find((s: any) => s.id === section.id);
    expect(unscored.entries.every((e: any) => e.scored === 0)).toBe(true);

    const [a, b] = unscored.entries;
    expect((await edit({ kind: "section", id: section.id, winnerEntryId: a.id })).status).toBe(200);
    let scored = (await sections(round.id)).find((s: any) => s.id === section.id);
    expect(scored.entries.find((e: any) => e.id === a.id)).toMatchObject({ wins: 1, scored: 1 });
    expect(scored.entries.find((e: any) => e.id === b.id)).toMatchObject({ wins: 0, scored: 1 });

    expect((await edit({ kind: "section", id: section.id, winnerEntryId: b.id })).status).toBe(200);
    scored = (await sections(round.id)).find((s: any) => s.id === section.id);
    expect(scored.entries.find((e: any) => e.id === b.id)).toMatchObject({ wins: 1, scored: 1 });
    expect(scored.entries.find((e: any) => e.id === a.id)).toMatchObject({ wins: 0, scored: 1 });
  });

  it("lists sections in letter order, naming judges and rooms", async () => {
    const round = await findRound("VLD");
    const list = await sections(round.id);
    const letters = list.map((s: any) => s.letter ?? "");
    expect(letters).toEqual([...letters].sort((x, y) => x.localeCompare(y, undefined, { numeric: true })));
    expect(list.some((s: any) => s.judges.some((j: any) => j.name.length > 0))).toBe(true);
  });
});
