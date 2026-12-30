/**
 * HS policy tournament archive in D1: seed from a raw list, read by team
 * handle (any name order), school and season, and re-seed only on a new
 * version.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { RawHsArchiveTournament } from "@debate-ai/rankings/src/history/hs-tournament-archive";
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
  seedHsArchive,
} from "../hs-archive-store";

type Db = Parameters<typeof readHsArchiveTeam>[0];

const sample: RawHsArchiveTournament[] = [
  {
    y: 14,
    d: "v",
    n: "Chattahoochee Cougar Classic",
    p: [
      ["Alpharetta HS", "Alan Hesu & Priya Sharma", 6, 342.8],
      ["Pace Academy LS", "Tanner Lewis & Clyde Shepherd", 5, 345.7],
      ["Westminster Schools CK", "Colesy Cotter & Alex Kong", 5, 343.8],
      ["Roswell (GA) BR", "Akshay Bapat & Nathan Rice", 2, 336.1],
    ],
    e: [
      ["S", "Pace Academy LS", "Alpharetta HS", "2-1"],
      ["S", "Westminster CK", "Northview MP", "3-0"],
      ["F", "Pace Academy LS", "Westminster CK 2-1 Smith, Jones"],
    ],
    s: [
      ["Clyde Shepherd", 173.7],
      ["Alex Kong", 172.5],
      ["Alan Hesu", 171.9],
    ],
  },
  {
    y: 9,
    d: "n",
    n: "Glenbrooks",
    p: [["Northview MP", "Saisha Mediratta & Shivali Pandya", 4, 280]],
  },
];

function openDb(): Db {
  resetHsArchiveForTests();
  return drizzle(createClient({ url: ":memory:" }), { schema }) as unknown as Db;
}

afterEach(() => resetHsArchiveForTests());

describe("hs archive store", () => {
  it("seeds a raw archive once and reads it back", async () => {
    const db = openDb();
    expect(await hsArchiveSeedVersion(db)).toBeNull();
    expect(await ensureHsArchiveSeeded(db, sample)).toEqual({ seeded: true });
    expect(await hsArchiveSeedVersion(db)).toBe(HS_ARCHIVE_SEED_VERSION);
    expect(await ensureHsArchiveSeeded(db, sample)).toEqual({ seeded: false });

    const seasons = await readHsArchiveSeasons(db);
    expect(seasons[0]).toBe(2015);
    expect(seasons.at(-1)).toBe(2010);

    const schools = await readHsArchiveSchools(db);
    expect(schools.length).toBeGreaterThan(0);
    const westminster = schools.find((school) => school.key === "westminster");
    expect(westminster).toMatchObject({ name: "Westminster", lastYear: 2015 });

    const team = await readHsArchiveTeam(db, "westminster-cotter-kong");
    expect(team.length).toBeGreaterThan(0);
    expect(team.every((line) => line.handle === "westminster-cotter-kong")).toBe(true);
    const cougar = team.find((line) => line.tournament === "Chattahoochee Cougar Classic" && line.year === 2015);
    expect(cougar).toMatchObject({ wins: 5, losses: 1, elim: "Finalist" });
    expect(cougar?.speakers).toEqual([{ name: "Alex Kong", rank: 2 }]);

    expect((await readHsArchiveTeam(db, "westminster-kong-cotter")).length).toBe(team.length);

    const school = await readHsArchiveSchool(db, "westminster");
    expect(school.length).toBeGreaterThan(0);
    expect(new Set(school.map((line) => line.schoolKey))).toEqual(new Set(["westminster"]));

    const season = await readHsArchiveSeason(db, 2010);
    expect(season.length).toBeGreaterThan(0);
    expect(season.every((line) => line.year === 2010)).toBe(true);
  });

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

  it("does not seed without a raw list", async () => {
    const db = openDb();
    expect(await ensureHsArchiveSeeded(db)).toEqual({ seeded: false });
    expect(await hsArchiveSeedVersion(db)).toBeNull();
    await seedHsArchive(db, sample);
    expect(await hsArchiveSeedVersion(db)).toBe(HS_ARCHIVE_SEED_VERSION);
  });
});
