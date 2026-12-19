/**
 * NDT school-history D1 store.
 */
import { createClient } from "@libsql/client";
import { drizzle as drizzleD1 } from "drizzle-orm/d1";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import type { NdtSchoolHistory } from "@debate-ai/rankings/src/sync/ndt-school-history";
import * as schema from "../../database/schema";
import {
  countNdtSchools,
  countNdtTeamResults,
  markRankingsJsonSeed,
  readNdtSchoolHistory,
  readRankingsJsonSeedHash,
  resetNdtTablesForTests,
  saveNdtSchoolHistory,
} from "../ndt-school-history-store";
import { rankingsJsonHash } from "../rankings-seed-sql";
import { libsqlD1Binding } from "./libsql-d1-binding";

type Db = Parameters<typeof readNdtSchoolHistory>[0];

const DRIVERS: Array<[string, () => Db]> = [
  ["libsql", () => drizzle(createClient({ url: ":memory:" }), { schema }) as unknown as Db],
  ["D1", () => drizzleD1(libsqlD1Binding() as unknown as Parameters<typeof drizzleD1>[0], { schema }) as unknown as Db],
];

function school(name: string): NdtSchoolHistory {
  return {
    school: name,
    years: [2019, 2020],
    elims: [{ year: 2020, team: "A & B", round: "Octas" }],
    championships: [],
    atLargeBids: [],
    copelandWinners: [],
    speakerAwards: [{ year: 2019, speaker: "A" }],
    coachingAwards: [],
  };
}

describe.each(DRIVERS)("NDT school-history store (%s)", (_driver, open) => {
  function freshDb() {
    resetNdtTablesForTests();
    return open();
  }

  it("returns null before anything is saved", async () => {
    expect(await readNdtSchoolHistory(freshDb())).toBeNull();
    expect(await countNdtSchools(freshDb())).toBe(0);
    expect(await countNdtTeamResults(freshDb())).toBe(0);
  });

  it("round-trips schools with nested awards", async () => {
    const db = freshDb();
    const schools = [school("Emory University (GA)"), school("Harvard University (MA)")];
    await saveNdtSchoolHistory(db, schools);
    expect(await readNdtSchoolHistory(db)).toEqual(schools);
    expect(await countNdtSchools(db)).toBe(2);
    expect(await countNdtTeamResults(db)).toBe(2);
  });

  it("replaces prior rows on a second save", async () => {
    const db = freshDb();
    await saveNdtSchoolHistory(db, [school("Emory University (GA)")]);
    await saveNdtSchoolHistory(db, [school("Northwestern University (IL)")]);
    const saved = await readNdtSchoolHistory(db);
    expect(saved).toHaveLength(1);
    expect(saved?.[0]?.school).toBe("Northwestern University (IL)");
  });

  it("records seed hashes", async () => {
    const db = freshDb();
    const hash = rankingsJsonHash([school("A")]);
    await markRankingsJsonSeed(db, "ndt-school-history", hash, 1);
    expect(await readRankingsJsonSeedHash(db, "ndt-school-history")).toBe(hash);
  });
});
