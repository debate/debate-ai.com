/**
 * GET /api/rankings/ndt-history: auto-seed empty D1, never 503 on empty rows.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { NdtSchoolHistory } from "@debate-ai/rankings/src/sync/ndt-school-history";
import * as schema from "../../database/schema";

type Db = Awaited<ReturnType<typeof import("@/lib/database/context").getDBFromContext>>;

let db: Db | null = null;
let dbError: Error | null = null;
let seedError: Error | null = null;
let seedCalls = 0;

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => {
    if (dbError) throw dbError;
    if (!db) throw new Error("no D1 binding");
    return db;
  },
  getCorpusDBFromContext: async () => {
    if (dbError) throw dbError;
    if (!db) throw new Error("no D1 binding");
    return db;
  },
  getCloudflareContext: () => ({ env: {} }),
}));

vi.mock("@/lib/rankings/ndt-school-history-seed", async () => {
  const actual = await vi.importActual<typeof import("../ndt-school-history-seed")>(
    "../ndt-school-history-seed",
  );
  return {
    ...actual,
    ensureNdtSchoolHistorySeeded: async (database: Db) => {
      seedCalls += 1;
      if (seedError) throw seedError;
      return actual.ensureNdtSchoolHistorySeeded(database);
    },
  };
});

vi.spyOn(console, "error").mockImplementation(() => {});

const { GET } = await import("@/app/api/rankings/ndt-history/route");
const { resetNdtTablesForTests, saveNdtSchoolHistory } = await import("../ndt-school-history-store");
const { resetNdtSeedEnsureForTests } = await import("../ndt-school-history-seed");

function openDb(): Db {
  resetNdtTablesForTests();
  resetNdtSeedEnsureForTests();
  return drizzle(createClient({ url: ":memory:" }), { schema }) as unknown as Db;
}

function school(name: string, withElim = true): NdtSchoolHistory {
  return {
    school: name,
    years: [2020],
    // A row with team results so ensureNdtSchoolHistorySeeded treats D1 as
    // complete and does not replace the fixture with the full snapshot.
    elims: withElim
      ? [{ year: 2020, team: "Ada & Bo", round: "Quarters", record: "5-1", seed: 4 }]
      : [],
    championships: [],
    atLargeBids: [],
    copelandWinners: [],
    speakerAwards: [],
    coachingAwards: [],
  };
}

beforeEach(() => {
  db = null;
  dbError = null;
  seedError = null;
  seedCalls = 0;
  resetNdtSeedEnsureForTests();
  resetNdtTablesForTests();
});

afterEach(() => {
  db = null;
  dbError = null;
  seedError = null;
  resetNdtSeedEnsureForTests();
  resetNdtTablesForTests();
});

describe("GET /api/rankings/ndt-history", () => {
  it("returns seeded rows from D1", async () => {
    db = openDb();
    await saveNdtSchoolHistory(db, [school("Harvard University (MA)")]);
    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { source: string; schools: NdtSchoolHistory[] };
    expect(body.source).toBe("database");
    expect(body.schools).toHaveLength(1);
    expect(body.schools[0]?.school).toBe("Harvard University (MA)");
    expect(res.headers.get("Cache-Control")).toMatch(/max-age=3600/);
  });

  it("auto-seeds an empty D1 from the committed snapshot instead of 503", async () => {
    db = openDb();
    const res = await GET();
    expect(res.status).toBe(200);
    expect(seedCalls).toBe(1);
    const body = (await res.json()) as { source: string; schools: NdtSchoolHistory[]; error?: string };
    expect(body.source).toBe("database");
    expect(body.schools.length).toBeGreaterThan(100);
    expect(body.error).toBeUndefined();
  });

  it("answers 200 with an empty schools list when seed cannot run", async () => {
    db = openDb();
    seedError = new Error("seed unavailable");
    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { schools: unknown[]; error?: string };
    expect(body.schools).toEqual([]);
    expect(body.error).toMatch(/not seeded/);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("answers 503 only when D1 itself is unavailable", async () => {
    dbError = new Error("no D1 binding");
    const res = await GET();
    expect(res.status).toBe(503);
    const body = (await res.json()) as { schools: unknown[]; error?: string };
    expect(body.schools).toEqual([]);
    expect(body.error).toMatch(/database unavailable/);
  });
});
