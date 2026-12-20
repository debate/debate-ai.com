/**
 * HS policy tournament archive in D1: seed from the committed file, read by
 * team handle (any name order), school and season, and re-seed only on a new
 * version.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import {
  buildHsArchiveSeedStatements,
  ensureHsArchiveSeeded,
  hsArchiveHandleVariants,
  hsArchiveSeedVersion,
  HS_ARCHIVE_SEED_VERSION,
  readHsArchiveSchool,
  readHsArchiveSchools,
  readHsArchiveSeason,
  readHsArchiveSeasons,
  readHsArchiveTeam,
  resetHsArchiveForTests,
} from "../hs-archive-store";

type Db = Parameters<typeof readHsArchiveTeam>[0];

function openDb(): Db {
  resetHsArchiveForTests();
  return drizzle(createClient({ url: ":memory:" }), { schema }) as unknown as Db;
}

afterEach(() => resetHsArchiveForTests());

describe("hs archive store", () => {
  it("seeds the committed archive once and reads it back", async () => {
    const db = openDb();
    expect(await hsArchiveSeedVersion(db)).toBeNull();
    expect(await ensureHsArchiveSeeded(db)).toEqual({ seeded: true });
    expect(await hsArchiveSeedVersion(db)).toBe(HS_ARCHIVE_SEED_VERSION);
    expect(await ensureHsArchiveSeeded(db)).toEqual({ seeded: false });

    const seasons = await readHsArchiveSeasons(db);
    expect(seasons[0]).toBe(2015);
    expect(seasons.at(-1)).toBe(1983);

    const schools = await readHsArchiveSchools(db);
    expect(schools.length).toBeGreaterThan(500);
    const westminster = schools.find((school) => school.key === "westminster");
    expect(westminster).toMatchObject({ name: "Westminster", lastYear: 2015 });

    const team = await readHsArchiveTeam(db, "westminster-cotter-kong");
    expect(team.length).toBeGreaterThan(0);
    expect(team.every((line) => line.handle === "westminster-cotter-kong")).toBe(true);
    const cougar = team.find((line) => line.tournament === "Chattahoochee Cougar Classic" && line.year === 2015);
    expect(cougar).toMatchObject({ wins: 5, losses: 1, elim: "Finalist", teams: 60 });
    expect(cougar?.speakers).toEqual([{ name: "Alex Kong", rank: 5 }]);

    // A team page's handle keeps the rankings' name order.
    expect((await readHsArchiveTeam(db, "westminster-kong-cotter")).length).toBe(team.length);

    const school = await readHsArchiveSchool(db, "westminster");
    expect(school.length).toBeGreaterThan(300);
    expect(new Set(school.map((line) => line.schoolKey))).toEqual(new Set(["westminster"]));

    const season = await readHsArchiveSeason(db, 2010);
    expect(season.length).toBeGreaterThan(100);
    expect(season.every((line) => line.year === 2010)).toBe(true);
  }, 60_000);

  it("lists name-order variants of a handle", () => {
    expect(hsArchiveHandleVariants("westminster-kong-cotter")).toEqual([
      "westminster-kong-cotter",
      "westminster-cotter-kong",
    ]);
    expect(hsArchiveHandleVariants("glenbrook-north-smith-jones")).toContain("glenbrook-north-jones-smith");
    expect(hsArchiveHandleVariants("westminster")).toEqual(["westminster"]);
  });

  it("refuses an empty archive", () => {
    expect(() => buildHsArchiveSeedStatements({ tournaments: [], entries: [] })).toThrow(/nothing to seed/);
  });
});
