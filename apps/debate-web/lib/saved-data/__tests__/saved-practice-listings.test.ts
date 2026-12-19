/**
 * @fileoverview Export all's practice-board listings: the caller's Practice
 * Partners profile and Judge Pool listing, owner-scoped, against in-memory
 * SQLite; the per-table export, the missing-table fallback, and Restore
 * skipping both with a reason.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { judgePoolListings, practiceProfiles, user } from "../../database/schema";
import { exportAllOwnSavedData, exportOwnSqlTool } from "../saved-data-items";
import { parseRestoreFile, restoreOwnSqlTools } from "../saved-data-restore";
import {
  JUDGE_POOL_LISTING_KEY,
  PRACTICE_PROFILE_KEY,
  exportOwnJudgePoolListingRow,
  exportOwnPracticeListingRows,
  exportOwnPracticeProfileRow,
  isMissingPracticeListingTable,
  isPracticeListingKey,
} from "../saved-practice-listings";

const NOW = new Date("2026-12-12T12:00:00.000Z");
const SAVED_AT = new Date("2026-11-01T10:00:00.000Z");

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b")]);
  return db;
}

const preferences = { formats: ["pf"], styles: ["tech"], speed: "fast", level: "varsity", availability: ["weekends"], note: "Happy to judge LD too." };

async function seeded() {
  const db = await freshDb();
  await db.insert(practiceProfiles).values([
    { userId: "a", asCompetitor: true, asJudge: false, preferences: JSON.stringify(preferences), updatedAt: SAVED_AT },
    { userId: "b", asCompetitor: false, asJudge: true, preferences: JSON.stringify({ note: "not yours" }), updatedAt: SAVED_AT },
  ]);
  await db.insert(judgePoolListings).values([
    {
      userId: "a",
      active: true,
      // 2020 has passed: the board hides it, the export keeps what was saved.
      weekends: JSON.stringify(["2020-01-04", "2027-01-09"]),
      states: JSON.stringify(["CA", "NY"]),
      canTravel: true,
      formats: JSON.stringify(["pf", "ld"]),
      philosophy: "Tech over truth.",
      updatedAt: SAVED_AT,
    },
    { userId: "b", active: false, weekends: "[]", states: "[]", canTravel: false, formats: "[]", philosophy: "Other judge", updatedAt: SAVED_AT },
  ]);
  return db;
}

describe("isPracticeListingKey", () => {
  it("accepts only the two listing keys", () => {
    expect(isPracticeListingKey(PRACTICE_PROFILE_KEY)).toBe(true);
    expect(isPracticeListingKey(JUDGE_POOL_LISTING_KEY)).toBe(true);
    expect(isPracticeListingKey("topicNotes")).toBe(false);
    expect(isPracticeListingKey("")).toBe(false);
  });
});

describe("isMissingPracticeListingTable", () => {
  it("recognises a missing table, also when wrapped in a cause", () => {
    expect(isMissingPracticeListingTable(new Error("no such table: practice_profiles"))).toBe(true);
    expect(isMissingPracticeListingTable({ message: "query failed", cause: new Error('no such table: "judge_pool_listings"') })).toBe(true);
  });

  it("ignores other errors and other tables", () => {
    expect(isMissingPracticeListingTable(new Error("no such table: topic_notes"))).toBe(false);
    expect(isMissingPracticeListingTable(new Error("database is locked"))).toBe(false);
    expect(isMissingPracticeListingTable(null)).toBe(false);
  });
});

describe("practice-board listing rows", () => {
  it("exports the caller's profile with preferences parsed and no user id", async () => {
    const row = await exportOwnPracticeProfileRow(await seeded(), "a");
    expect(row).toEqual({ asCompetitor: true, asJudge: false, preferences, updatedAt: SAVED_AT.toISOString() });
  });

  it("exports the caller's judge listing as stored, past weekends included", async () => {
    const row = await exportOwnJudgePoolListingRow(await seeded(), "a");
    expect(row).toEqual({
      active: true,
      weekends: ["2020-01-04", "2027-01-09"],
      states: ["CA", "NY"],
      canTravel: true,
      formats: ["pf", "ld"],
      philosophy: "Tech over truth.",
      updatedAt: SAVED_AT.toISOString(),
    });
  });

  it("keeps a JSON column that doesn't parse as its text", async () => {
    const db = await freshDb();
    await db.insert(practiceProfiles).values({ userId: "a", asCompetitor: true, asJudge: true, preferences: "{broken", updatedAt: SAVED_AT });
    expect((await exportOwnPracticeProfileRow(db, "a"))?.preferences).toBe("{broken");
  });

  it("answers empty lists for a user with neither, never another user's rows", async () => {
    const db = await seeded();
    await db.insert(user).values({ id: "c", name: "c", email: "c@example.com", createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
    expect(await exportOwnPracticeListingRows(db, "c")).toEqual({ practiceProfile: [], judgePoolListing: [] });
    const own = await exportOwnPracticeListingRows(db, "a");
    expect(JSON.stringify(own)).not.toContain("not yours");
    expect(JSON.stringify(own)).not.toContain("Other judge");
  });

  it("answers nothing saved when the tables don't exist", async () => {
    const db = await freshDb();
    await db.run(sql`DROP TABLE practice_profiles`);
    await db.run(sql`DROP TABLE judge_pool_listings`);
    expect(await exportOwnPracticeListingRows(db, "a")).toEqual({ practiceProfile: [], judgePoolListing: [] });
  });
});

describe("Export all and the per-table export", () => {
  it("puts both listings in Export all's moreSavedWork, only the caller's", async () => {
    const archive = JSON.parse((await exportAllOwnSavedData(await seeded(), "a", NOW)).body);
    expect(archive.moreSavedWork.practiceProfile).toEqual([{ asCompetitor: true, asJudge: false, preferences, updatedAt: SAVED_AT.toISOString() }]);
    expect(archive.moreSavedWork.judgePoolListing).toHaveLength(1);
    expect(archive.moreSavedWork.judgePoolListing[0].philosophy).toBe("Tech over truth.");
    expect(archive.moreSavedWorkTruncated).toEqual([]);
  });

  it("serves each listing on its own through exportOwnSqlTool, with an empty list when there is none", async () => {
    const db = await seeded();
    const profile = await exportOwnSqlTool(db, "a", PRACTICE_PROFILE_KEY, NOW);
    expect(profile!.filename).toBe("moreSavedWork-practiceprofile-2026-12-12.json");
    const body = JSON.parse(profile!.body);
    expect(Object.keys(body)).toEqual(["exportedAt", "moreSavedWork", "moreSavedWorkTruncated"]);
    expect(Object.keys(body.moreSavedWork)).toEqual([PRACTICE_PROFILE_KEY]);
    expect(body.moreSavedWork.practiceProfile[0].preferences).toEqual(preferences);

    const listing = JSON.parse((await exportOwnSqlTool(db, "a", JUDGE_POOL_LISTING_KEY, NOW))!.body);
    expect(listing.moreSavedWork.judgePoolListing[0].states).toEqual(["CA", "NY"]);

    const none = JSON.parse((await exportOwnSqlTool(await freshDb(), "a", JUDGE_POOL_LISTING_KEY, NOW))!.body);
    expect(none.moreSavedWork).toEqual({ judgePoolListing: [] });
  });
});

describe("Restore", () => {
  it("skips both listings with a reason and leaves the live rows alone", async () => {
    const db = await seeded();
    const file = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    file.moreSavedWork.practiceProfile[0].asJudge = true;
    const parsed = parseRestoreFile(file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const groups = parsed.moreSavedWork.filter((group) => isPracticeListingKey(group.key));
    const { restored, skipped } = await restoreOwnSqlTools(db, "a", groups, NOW);
    expect(restored).toEqual({});
    expect(skipped).toEqual([
      { kind: "moreSavedWork", title: "Practice partner profile · 1 row", reason: "Restore doesn't bring this back; edit it on the Practice Debates board." },
      { kind: "moreSavedWork", title: "Judge pool listing · 1 row", reason: "Restore doesn't bring this back; edit it on the Practice Debates board." },
    ]);
    expect((await exportOwnPracticeProfileRow(db, "a"))?.asJudge).toBe(false);
  });
});
