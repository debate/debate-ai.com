/**
 * Empty-D1 auto-seed for NDT school history.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, describe, expect, it } from "vitest";
import * as schema from "../../database/schema";
import {
  ensureNdtSchoolHistorySeeded,
  resetNdtSeedEnsureForTests,
  seedNdtSchoolHistoryFromBundle,
} from "../ndt-school-history-seed";
import {
  countNdtSchools,
  readNdtSchoolHistory,
  resetNdtTablesForTests,
} from "../ndt-school-history-store";

type Db = Parameters<typeof readNdtSchoolHistory>[0];

function openDb(): Db {
  resetNdtTablesForTests();
  resetNdtSeedEnsureForTests();
  return drizzle(createClient({ url: ":memory:" }), { schema }) as unknown as Db;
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
  });

  it("ensure seeds once, then reports already present", async () => {
    const db = openDb();
    const first = await ensureNdtSchoolHistorySeeded(db);
    expect(first.seeded).toBe(true);
    expect(first.schools).toBeGreaterThan(0);
    const second = await ensureNdtSchoolHistorySeeded(db);
    expect(second).toEqual({ schools: first.schools, seeded: false });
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
