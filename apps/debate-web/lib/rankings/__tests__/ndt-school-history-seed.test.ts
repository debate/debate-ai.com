/**
 * Empty-D1 auto-seed for NDT school history, including repair of a schools-only
 * partial seed that left college all-time / GOAT without NDT elims.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { NdtSchoolHistory } from "@debate-ai/rankings/src/sync/ndt-school-history";
import * as schema from "../../database/schema";
import {
  ensureNdtSchoolHistorySeeded,
  isNdtSchoolHistoryComplete,
  resetNdtSeedEnsureForTests,
  seedNdtSchoolHistoryFromBundle,
} from "../ndt-school-history-seed";
import {
  countNdtSchools,
  countNdtTeamResults,
  readNdtSchoolHistory,
  resetNdtTablesForTests,
  saveNdtSchoolHistory,
} from "../ndt-school-history-store";

type Db = Parameters<typeof readNdtSchoolHistory>[0];

function openDb(): Db {
  resetNdtTablesForTests();
  resetNdtSeedEnsureForTests();
  return drizzle(createClient({ url: ":memory:" }), { schema }) as unknown as Db;
}

/** Schools + years only — the incomplete production shape that hid college GOAT. */
function yearsOnlySchool(name: string): NdtSchoolHistory {
  return {
    school: name,
    years: [2019, 2020],
    elims: [],
    championships: [],
    atLargeBids: [],
    copelandWinners: [],
    speakerAwards: [],
    coachingAwards: [],
  };
}

afterEach(() => {
  resetNdtSeedEnsureForTests();
  resetNdtTablesForTests();
});

describe("NDT school-history auto-seed", () => {
  it("loads the committed snapshot into an empty database", async () => {
    const db = openDb();
    expect(await countNdtSchools(db)).toBe(0);
    const result = await seedNdtSchoolHistoryFromBundle(db);
    expect(result.schools).toBeGreaterThan(100);
    const schools = await readNdtSchoolHistory(db);
    expect(schools?.length).toBe(result.schools);
    expect(schools?.[0]?.school).toEqual(expect.any(String));
    expect(await countNdtTeamResults(db)).toBeGreaterThan(0);
    expect(await isNdtSchoolHistoryComplete(db)).toBe(true);
  });

  it("ensure seeds once, then reports already present", async () => {
    const db = openDb();
    const first = await ensureNdtSchoolHistorySeeded(db);
    expect(first.seeded).toBe(true);
    expect(first.schools).toBeGreaterThan(0);
    const second = await ensureNdtSchoolHistorySeeded(db);
    expect(second).toEqual({ schools: first.schools, seeded: false });
  });

  it("re-seeds when schools exist but team results are missing", async () => {
    const db = openDb();
    await saveNdtSchoolHistory(db, [yearsOnlySchool("Harvard University (MA)"), yearsOnlySchool("Emory University (GA)")]);
    expect(await countNdtSchools(db)).toBe(2);
    expect(await countNdtTeamResults(db)).toBe(0);
    expect(await isNdtSchoolHistoryComplete(db)).toBe(false);

    const result = await ensureNdtSchoolHistorySeeded(db);
    expect(result.seeded).toBe(true);
    expect(result.schools).toBeGreaterThan(100);
    expect(await isNdtSchoolHistoryComplete(db)).toBe(true);
    const schools = await readNdtSchoolHistory(db);
    expect(schools?.some((row) => (row.elims?.length ?? 0) > 0)).toBe(true);
  });

  it("shares one in-flight ensure across concurrent callers", async () => {
    const db = openDb();
    const [a, b] = await Promise.all([ensureNdtSchoolHistorySeeded(db), ensureNdtSchoolHistorySeeded(db)]);
    expect(a.seeded).toBe(true);
    expect(b.seeded).toBe(true);
    expect(a.schools).toBe(b.schools);
    expect(await countNdtSchools(db)).toBe(a.schools);
  });
});
