/**
 * @fileoverview `fillTournamentBrackets` against a real in-memory SQLite
 * `videos` table, with College Debate Results served from the Shirley fixture.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { COLLEGE_RESULTS_API } from "@debate-ai/videos-admin/src/lib/college-results";
import shirley from "../../../../../packages/videos/debate-videos-admin/test/fixtures/college-results-shirley-2026.json";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { videos } from "../../database/schema";

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  return drizzle(client, { schema });
}

type Db = Awaited<ReturnType<typeof freshDb>>;

function stubFetch() {
  return vi.fn(async (url: string | URL | Request) => {
    const path = String(url).slice(COLLEGE_RESULTS_API.length);
    if (path === "/tournaments?season=2026-2027&page=1") return new Response(JSON.stringify(shirley.season), { status: 200 });
    return new Response("{}", { status: 404 });
  });
}

const round = (videoId: string, overrides: Partial<typeof videos.$inferInsert> = {}): typeof videos.$inferInsert => ({
  videoId,
  source: "round",
  title: videoId,
  publishedAt: "2026-11-17",
  style: 4,
  tournament: "Shirley",
  seasonYear: 2027,
  ...overrides,
});

let db: Db;
let fillTournamentBrackets: typeof import("../fill-tournament-brackets").fillTournamentBrackets;
let listTournamentBracketRows: typeof import("../fill-tournament-brackets").listTournamentBracketRows;

beforeEach(async () => {
  vi.resetModules();
  ({ fillTournamentBrackets, listTournamentBracketRows } = await import("../fill-tournament-brackets"));
  db = await freshDb();
});

const row = async (id: string) => (await db.select().from(videos).where(eq(videos.videoId, id)))[0];

describe("fillTournamentBrackets", () => {
  it("saves a unique college tournament match and lists unmatched rounds", async () => {
    await db.insert(videos).values([
      round("final"),
      round("missing", { tournament: "Nowhere Open" }),
      round("lecture", { source: "lecture", style: null, tournament: null }),
    ]);
    const result = await fillTournamentBrackets(db, {
      fetchImpl: stubFetch() as unknown as typeof fetch,
      requestDelayMs: 0,
      now: 1_800_000_000,
    });
    expect(result).toMatchObject({ checked: 2, remaining: 0, total: 2, statuses: { matched: 1, not_found: 1 } });
    expect(await row("final")).toMatchObject({
      bracketStatus: "matched",
      bracketSource: "college",
      bracketTournamentId: 2014,
      resultsTournamentId: 2014,
      bracketCheckedAt: 1_800_000_000,
    });
    expect(await listTournamentBracketRows(db, ["not_found"])).toMatchObject({ total: 1, rows: [{ videoId: "missing" }] });
    expect(await listTournamentBracketRows(db, ["matched"])).toMatchObject({ total: 1, rows: [{ videoId: "final", tournamentId: 2014 }] });
  });

  it("does not overwrite a results tournament id the round lookup already stored", async () => {
    await db.insert(videos).values([round("kept", { resultsTournamentId: 999 })]);
    await fillTournamentBrackets(db, { fetchImpl: stubFetch() as unknown as typeof fetch, requestDelayMs: 0, now: 1 });
    expect((await row("kept"))?.resultsTournamentId).toBe(999);
    expect((await row("kept"))?.bracketTournamentId).toBe(2014);
  });
});
