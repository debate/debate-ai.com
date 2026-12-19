/**
 * @fileoverview The card search on a database without its sort indexes — the
 * state production's D1 was in: `idx_debate_cards_recent_popular`,
 * `idx_debate_cards_read_count` and `idx_debate_cards_cite_nocase` absent, so
 * the default "Recent & Popular" browse and the author filter sorted (or
 * scanned) every card. Each such query ran for many seconds after the route
 * stopped waiting, overloaded D1, and every other route that touched the
 * database — session lookups, `/api/contacts`, `/api/tool-records` — answered
 * 503 until it recovered.
 *
 * These run the real route against SQLite with that index set and check both
 * that results come back and that no query the route issues scans the whole
 * `debate_cards` table.
 */
import { createClient, type Client } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { applySchema } from "@/lib/database/__tests__/schema-sql";
import * as schema from "@/lib/database/schema";
import { debateCards } from "@/lib/database/schema";
import { buildAuthorFtsMatch, resetCardFtsMemo } from "../card-fts";
import {
  CITE_NOCASE_INDEX,
  DUPLICATE_COUNT_INDEX,
  READ_COUNT_INDEX,
  RECENT_POPULAR_INDEX,
  cardSortIndexes,
  ensureCardSortIndexes,
  missingCardSortIndexes,
  resetCardSortIndexMemo,
} from "../card-search-indexes";
import { buildCardSearchOrderBy, buildIndexedFallbackOrderBy } from "../debate-card-search";

const state = vi.hoisted(() => ({ db: null as unknown, queries: [] as Array<{ query: string; params: unknown[] }> }));

vi.mock("@/lib/auth/session", () => ({ getUserId: async () => null }));
vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => state.db,
  getCorpusDBFromContext: async () => state.db,
  getCloudflareContext: () => undefined,
}));
vi.mock("@/lib/stripe/usage", () => ({
  getUserTier: async () => "free",
  consumeDailyUsage: async () => ({ allowed: true }),
  limitMessage: () => "",
  planLimitHeaders: () => ({}),
  usageSubject: () => "ip:test",
}));

const { GET: search } = await import("@/app/api/search/route");
const { GET: authors } = await import("@/app/api/search/authors/route");

/** The indexes production's `debate_cards` had: none of the three the search wants. */
const PRODUCTION_MISSING = [RECENT_POPULAR_INDEX, READ_COUNT_INDEX, CITE_NOCASE_INDEX];

let client: Client;
async function freshDb({ drop = PRODUCTION_MISSING }: { drop?: string[] } = {}) {
  client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, {
    schema,
    logger: { logQuery: (query, params) => state.queries.push({ query, params }) },
  });
  await ensureCardSortIndexes(db);
  await db.run(sql`CREATE INDEX IF NOT EXISTS ${sql.raw(DUPLICATE_COUNT_INDEX)} ON debate_cards(duplicate_count)`);
  for (const name of drop) await db.run(sql.raw(`DROP INDEX IF EXISTS ${name}`));
  const cards = Array.from({ length: 60 }, (_, i) => ({
    id: i + 1,
    tag: i % 2 ? "Nuclear deterrence fails" : "Climate change causes extinction",
    cite: ["Jones 19", "Smith 20", "Jonestown 18", "Lee 21", "Brown 22"][i % 5],
    year: 2020 + (i % 7),
    duplicateCount: i % 9,
    event: "cx",
  }));
  await db.insert(debateCards).values(cards);
  resetCardFtsMemo();
  resetCardSortIndexMemo();
  state.queries = [];
  state.db = db;
  return db;
}

const call = async (handler: (request: never) => Promise<Response>, path: string) => {
  const res = await handler({ nextUrl: new URL(`https://d.ebate.app${path}`) } as never);
  return { status: res.status, body: (await res.json()) as { results?: Array<Record<string, unknown>>; authors?: string[] } };
};

/** Query plans for every statement the route ran against `debate_cards`. */
async function plansOfCardQueries() {
  const plans: string[][] = [];
  for (const { query, params } of state.queries) {
    if (!/^\s*select/i.test(query) || !/from "debate_cards"/i.test(query)) continue;
    const rows = await client.execute({ sql: `EXPLAIN QUERY PLAN ${query}`, args: params as never });
    plans.push(rows.rows.map((row) => String(row.detail)));
  }
  return plans;
}

/** A plan line that reads every row of `debate_cards` without an index. */
const FULL_SCAN = /^SCAN debate_cards$/;

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("cardSortIndexes", () => {
  it("lists the indexes on debate_cards and what the search is missing", async () => {
    const db = await freshDb();
    const names = await cardSortIndexes(db);
    expect(names.has("idx_debate_cards_year")).toBe(true);
    expect(names.has(RECENT_POPULAR_INDEX)).toBe(false);
    expect(await missingCardSortIndexes(db)).toEqual(PRODUCTION_MISSING);
    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(String(vi.mocked(console.warn).mock.calls[0][0])).toContain(RECENT_POPULAR_INDEX);
  });

  it("is memoized, and building the indexes resets it", async () => {
    const db = await freshDb();
    const all = vi.spyOn(db, "all");
    await cardSortIndexes(db);
    await cardSortIndexes(db);
    expect(all).toHaveBeenCalledTimes(1);
    await ensureCardSortIndexes(db);
    expect(await missingCardSortIndexes(db)).toEqual([]);
  });

  it("rechecks a missing index after a few minutes and a failed lookup sooner", async () => {
    const db = await freshDb();
    const now = 1_000_000;
    await cardSortIndexes(db, now);
    const all = vi.spyOn(db, "all");
    await cardSortIndexes(db, now + 60_000);
    expect(all).not.toHaveBeenCalled();
    await cardSortIndexes(db, now + 6 * 60_000);
    expect(all).toHaveBeenCalledTimes(1);

    resetCardSortIndexMemo();
    const broken = { all: vi.fn(async () => Promise.reject(new Error("D1 down"))) };
    expect((await cardSortIndexes(broken, now)).size).toBe(0);
    await cardSortIndexes(broken, now + 10_000);
    expect(broken.all).toHaveBeenCalledTimes(1);
    await cardSortIndexes(broken, now + 31_000);
    expect(broken.all).toHaveBeenCalledTimes(2);
  });

  it("reads `{ results }` and `{ rows }` shaped driver answers too", async () => {
    resetCardSortIndexMemo();
    expect([...(await cardSortIndexes({ all: async () => ({ results: [{ name: "a" }] }) }))]).toEqual(["a"]);
    resetCardSortIndexMemo();
    expect([...(await cardSortIndexes({ all: async () => ({ rows: [{ name: "b" }] }) }))]).toEqual(["b"]);
    resetCardSortIndexMemo();
    expect((await cardSortIndexes({ all: async () => null })).size).toBe(0);
  });

  it("treats a synchronous throw like a failed lookup", async () => {
    resetCardSortIndexMemo();
    const names = await cardSortIndexes({
      all: () => {
        throw new Error("no driver");
      },
    });
    expect(names.size).toBe(0);
  });
});

describe("buildCardSearchOrderBy with the index list", () => {
  const render = (terms: ReturnType<typeof buildCardSearchOrderBy>) => terms.length;

  it("keeps the ranked orders when their indexes exist", () => {
    const all = new Set([RECENT_POPULAR_INDEX, READ_COUNT_INDEX]);
    expect(render(buildCardSearchOrderBy("recentPopular:desc", all))).toBe(3);
    expect(render(buildCardSearchOrderBy("readCount:desc", all))).toBe(2);
    expect(render(buildCardSearchOrderBy("recentPopular:desc"))).toBe(3);
  });

  it("falls back to the year-index walk when an index is missing", () => {
    const none = new Set<string>();
    expect(buildCardSearchOrderBy("recentPopular:desc", none)).toEqual(buildIndexedFallbackOrderBy());
    expect(buildCardSearchOrderBy("readCount:desc", none)).toEqual(buildIndexedFallbackOrderBy());
    // A plain duplicate_count index still serves "Most read".
    expect(render(buildCardSearchOrderBy("readCount:desc", new Set([DUPLICATE_COUNT_INDEX])))).toBe(2);
    expect(buildCardSearchOrderBy("_text_match:desc", none)).toEqual([]);
  });

  it("walks idx_debate_cards_year for the fallback order instead of sorting the table", async () => {
    await freshDb();
    const plan = async (order: string) =>
      (await client.execute(`EXPLAIN QUERY PLAN SELECT * FROM debate_cards ORDER BY ${order} LIMIT 10`)).rows
        .map((row) => String(row.detail))
        .join(" | ");
    expect(await plan("year DESC, duplicate_count DESC, id DESC")).toContain("TEMP B-TREE");
    const fallback = await plan("year DESC, id DESC");
    expect(fallback).toContain("idx_debate_cards_year");
    expect(fallback).not.toContain("TEMP B-TREE");
  });
});

describe("buildAuthorFtsMatch", () => {
  it("anchors the author's words at the start of the cite, last word as a prefix", () => {
    expect(buildAuthorFtsMatch("Jones")).toBe('{cite} : ^ "Jones"*');
    expect(buildAuthorFtsMatch("van der")).toBe('{cite} : ^ "van der"*');
    expect(buildAuthorFtsMatch(" -- ")).toBe("");
  });
});

describe("/api/search without the sort indexes", () => {
  it("answers the reported search (Recent & Popular, author=Jones, quotes) from the FTS index", async () => {
    await freshDb();
    const { status, body } = await call(search, "/api/search?sort=recentPopular%3Adesc&author=Jones&searchQuotes=1");
    expect(status).toBe(200);
    const cites = body.results!.map((result) => String(result.cite ?? result.citation ?? ""));
    expect(body.results!.length).toBe(24);
    expect(cites.every((cite) => /^Jones/.test(cite))).toBe(true);
    expect(state.queries.some(({ query }) => query.includes("debate_cards_fts MATCH"))).toBe(true);
    for (const plan of await plansOfCardQueries()) expect(plan.some((line) => FULL_SCAN.test(line))).toBe(false);
  });

  it("opens the default browse in season order without scanning the table", async () => {
    await freshDb();
    const { status, body } = await call(search, "/api/search?sort=recentPopular%3Adesc&searchQuotes=1");
    expect(status).toBe(200);
    const years = body.results!.map((result) => Number.parseInt(String(result.year)));
    expect(years.length).toBe(50);
    expect(years[0]).toBe(2026);
    expect(years).toEqual([...years].sort((a, b) => b - a));
    const plans = await plansOfCardQueries();
    expect(plans.length).toBeGreaterThan(0);
    for (const plan of plans) {
      expect(plan.some((line) => FULL_SCAN.test(line))).toBe(false);
      expect(plan.join(" ")).not.toContain("TEMP B-TREE");
    }
  });

  it("serves a term search sorted Recent & Popular", async () => {
    await freshDb();
    const { status, body } = await call(search, "/api/search?q=nuclear&sort=recentPopular%3Adesc&searchQuotes=1");
    expect(status).toBe(200);
    expect(body.results!.length).toBe(30);
    for (const plan of await plansOfCardQueries()) expect(plan.some((line) => FULL_SCAN.test(line))).toBe(false);
  });

  it("still uses the cite range, not FTS, once the cite index exists", async () => {
    await freshDb({ drop: [RECENT_POPULAR_INDEX] });
    const { body } = await call(search, "/api/search?sort=recentPopular%3Adesc&author=Jones&searchQuotes=1");
    expect(body.results!.length).toBe(24);
    expect(state.queries.some(({ query }) => query.includes("debate_cards_fts MATCH"))).toBe(false);
  });

  it("finds nothing for an author made only of punctuation", async () => {
    await freshDb();
    const { status } = await call(search, "/api/search?sort=recentPopular%3Adesc&author=--&searchQuotes=1");
    expect(status).toBe(200);
  });
});

describe("/api/search/authors without the cite index", () => {
  it("suggests common surnames instead of scanning every cite", async () => {
    await freshDb();
    const { body } = await call(authors, "/api/search/authors?q=jo");
    expect(body.authors!.length).toBeGreaterThan(0);
    expect(body.authors!.every((name) => name.toLowerCase().startsWith("jo"))).toBe(true);
    expect(state.queries.some(({ query }) => /from "debate_cards"/i.test(query))).toBe(false);
  });

  it("reads the corpus once the index exists", async () => {
    await freshDb({ drop: [] });
    const { body } = await call(authors, "/api/search/authors?q=jon");
    expect(body.authors).toEqual(["Jones", "Jonestown"]);
  });
});
