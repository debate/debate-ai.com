/**
 * @fileoverview `fillTabroomResults` against an in-memory SQLite `videos`
 * table, with Tabroom served from the 2026 UCLA fixture. The lookup itself
 * is already covered in debate-videos-admin; this file exercises the batch
 * job that walks eligible HS rounds and writes the same columns as the
 * college fill.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { TABROOM_RESULTS_API, seasonDateRange } from "@debate-ai/videos-admin/src/lib/tabroom-results";
import ucla from "../../../../../packages/videos/debate-videos-admin/test/fixtures/tabroom-results-ucla-2026.json";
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
  const range = seasonDateRange("2025-2026")!;
  const seasonQuery = `/rest/tourns?${new URLSearchParams({
    startAfter: range.startAfter,
    startBefore: range.startBefore,
    publishedResults: "true",
    limit: "500",
    offset: "0",
    fields: "id,name,start,end,city,state,webname",
  })}`;
  const routes: Record<string, unknown> = {
    [seasonQuery]: ucla.season,
    "/rest/tourns/35001/rounds": ucla.rounds,
    ...Object.fromEntries(
      Object.entries(ucla.results).map(([name, body]) => [
        `/pages/invite/35001/OPLD/${name}/results`,
        body,
      ]),
    ),
  };
  return async (url: string | URL | Request) => {
    const path = String(url).slice(TABROOM_RESULTS_API.length);
    if (path in routes) return new Response(JSON.stringify(routes[path]), { status: 200 });
    if (path.startsWith("/rest/tourns?") && path.includes("offset=500")) {
      return new Response("[]", { status: 200 });
    }
    return new Response("{}", { status: 404 });
  };
}

const round = (videoId: string, overrides: Partial<typeof videos.$inferInsert> = {}): typeof videos.$inferInsert => ({
  videoId,
  source: "round",
  title: videoId,
  publishedAt: "2026-01-19",
  style: 3,
  tournament: "UCLA",
  seasonYear: 2026,
  ...overrides,
});

let db: Db;
let fillTabroomResults: typeof import("../fill-tabroom-results").fillTabroomResults;
let listTabroomResultRows: typeof import("../fill-tabroom-results").listTabroomResultRows;
beforeEach(async () => {
  ({ fillTabroomResults, listTabroomResultRows } = await import("../fill-tabroom-results"));
  db = await freshDb();
});

async function row(id: string) {
  const [found] = await db.select().from(videos).where(eq(videos.videoId, id));
  return found;
}

describe("fillTabroomResults", () => {
  it("saves judges, winner and ballots for high-school rounds only", async () => {
    await db.insert(videos).values([
      round("final", { roundLevel: "Finals", affTeam: "Mission San Jose SL", negTeam: "Valley Christian YN" }),
      round("college", { style: 4, roundLevel: "Finals", affTeam: "Michigan BS", negTeam: "Emory GY" }),
      round("lecture", { source: "lecture", affTeam: null, negTeam: null }),
    ]);

    const result = await fillTabroomResults(db, {
      fetchImpl: stubFetch() as unknown as typeof fetch,
      requestDelayMs: 0,
      now: 1_800_000_000,
    });

    expect(result).toMatchObject({ checked: 1, remaining: 0, total: 1, statuses: { verified: 1 } });
    expect(await row("final")).toMatchObject({
      affWin: false,
      judgeDecision: "3-0",
      resultsStatus: "verified",
      resultsCheckedAt: 1_800_000_000,
    });
    expect((await row("college"))?.resultsCheckedAt).toBeNull();
  });

  it("records not-found rounds and lists them", async () => {
    await db.insert(videos).values(
      round("missing", { roundLevel: "Finals", affTeam: "Nobody AB", negTeam: "Nobody CD" }),
    );
    await fillTabroomResults(db, { fetchImpl: stubFetch() as unknown as typeof fetch, requestDelayMs: 0, now: 100 });
    const listed = await listTabroomResultRows(db, ["not_found"]);
    expect(listed.total).toBe(1);
    expect(listed.rows[0]).toMatchObject({ videoId: "missing", status: "not_found" });
    expect((await listTabroomResultRows(db, ["DROP"])).total).toBe(0);
  });
});
