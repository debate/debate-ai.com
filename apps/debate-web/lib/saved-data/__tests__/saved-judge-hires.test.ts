/**
 * @fileoverview Export all's Judge Pool hire requests (`saved-judge-hires.ts`)
 * against in-memory SQLite: only requests the caller sent or received, each as
 * the Judge Pool shows it (their side, names only, a deleted account by the
 * page's placeholder), oldest first with a cap, a missing table read as
 * nothing saved, the same list in Export all and the Practice Debates file,
 * and Restore skipping it.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { judgeHireRequests, user } from "../../database/schema";
import { exportAllOwnSavedData, exportOwnPracticeDebates, exportOwnSqlTool, PRACTICE_DEBATES_PARTS } from "../saved-data-items";
import { parseRestoreFile, restoreOwnSqlTools } from "../saved-data-restore";
import { DELETED_ACCOUNT_NAME, JUDGE_HIRE_REQUESTS_KEY, exportOwnJudgeHireRows, isMissingJudgeHireTable } from "../saved-judge-hires";

const NOW = new Date("2026-12-13T12:00:00.000Z");
const at = (minutesAgo: number) => new Date(NOW.getTime() - minutesAgo * 60_000);

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string, name: string) => ({ id, name, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a", "Ada"), row("b", "Ben"), row("c", "Cy"), row("d", "Dee")]);
  return db;
}

const hire = (id: string, fields: Partial<typeof judgeHireRequests.$inferInsert>, minutesAgo: number) => ({
  id,
  organizerId: "a",
  judgeId: "b",
  tournamentName: `Tournament ${id}`,
  weekend: "2027-01-09",
  createdAt: at(minutesAgo),
  updatedAt: at(minutesAgo),
  ...fields,
});

async function seeded() {
  const db = await freshDb();
  await db.insert(judgeHireRequests).values([
    // Ada hires Ben; Ben accepted.
    hire("h1", { status: "accepted", offer: "$150 + travel", message: "Two flights, please." }, 50),
    // Cy hires Ada; still pending.
    hire("h2", { organizerId: "c", judgeId: "a", status: "pending", offer: "$80" }, 40),
    // Ada cancelled a request to Dee.
    hire("h3", { judgeId: "d", status: "cancelled" }, 30),
    // Not Ada's.
    hire("x1", { organizerId: "c", judgeId: "d", tournamentName: "Not yours", message: "secret" }, 10),
  ]);
  return db;
}

describe("isMissingJudgeHireTable", () => {
  it("recognises the missing table, also wrapped in a cause", () => {
    expect(isMissingJudgeHireTable(new Error("no such table: judge_hire_requests"))).toBe(true);
    expect(isMissingJudgeHireTable({ message: "failed", cause: new Error('no such table: "judge_hire_requests"') })).toBe(true);
  });

  it("ignores other errors and other tables", () => {
    expect(isMissingJudgeHireTable(new Error("no such table: judge_pool_listings"))).toBe(false);
    expect(isMissingJudgeHireTable(new Error("database is locked"))).toBe(false);
    expect(isMissingJudgeHireTable(null)).toBe(false);
  });
});

describe("exportOwnJudgeHireRows", () => {
  it("lists every request the caller sent or received, oldest first, never anyone else's", async () => {
    const { rows, truncated } = await exportOwnJudgeHireRows(await seeded(), "a", 100);
    expect(rows.map((row) => [row.id, row.role, row.status])).toEqual([
      ["h1", "organizer", "accepted"],
      ["h2", "judge", "pending"],
      ["h3", "organizer", "cancelled"],
    ]);
    expect(truncated).toBe(false);
    const body = JSON.stringify(rows);
    expect(body).not.toContain("Not yours");
    expect(body).not.toContain("secret");
  });

  it("shows each request as the Judge Pool does, both people by name", async () => {
    const { rows } = await exportOwnJudgeHireRows(await seeded(), "a", 100);
    expect(rows[0]).toEqual({
      id: "h1",
      role: "organizer",
      status: "accepted",
      organizer: "Ada",
      judge: "Ben",
      tournamentName: "Tournament h1",
      weekend: "2027-01-09",
      offer: "$150 + travel",
      message: "Two flights, please.",
      createdAt: at(50).toISOString(),
      updatedAt: at(50).toISOString(),
    });
    expect(rows[1]).toMatchObject({ organizer: "Cy", judge: "Ada", offer: "$80", message: "" });
  });

  it("never carries account ids or emails", async () => {
    const body = JSON.stringify((await exportOwnJudgeHireRows(await seeded(), "a", 100)).rows);
    expect(body).not.toContain("@example.com");
    expect(body).not.toMatch(/"(organizerId|judgeId|image)"/);
  });

  it("names a person whose account is gone as the page does", async () => {
    const db = await seeded();
    // The cascade would drop the row with its account; switch it off to leave a request naming a missing account.
    await db.run(sql`PRAGMA foreign_keys = OFF`);
    await db.run(sql`DELETE FROM user WHERE id = 'd'`);
    const after = await exportOwnJudgeHireRows(db, "a", 100);
    expect(after.rows.find((row) => row.id === "h3")).toMatchObject({ organizer: "Ada", judge: DELETED_ACCOUNT_NAME });
  });

  it("stops at the cap and flags the cut-off list", async () => {
    const { rows, truncated } = await exportOwnJudgeHireRows(await seeded(), "a", 2);
    expect(rows.map((row) => row.id)).toEqual(["h1", "h2"]);
    expect(truncated).toBe(true);
    expect((await exportOwnJudgeHireRows(await seeded(), "a", 3)).truncated).toBe(false);
  });

  it("answers an empty list for someone with no requests, and when the table doesn't exist", async () => {
    expect(await exportOwnJudgeHireRows(await freshDb(), "a", 100)).toEqual({ rows: [], truncated: false });
    const db = await freshDb();
    await db.run(sql`DROP TABLE judge_hire_requests`);
    expect(await exportOwnJudgeHireRows(db, "a", 100)).toEqual({ rows: [], truncated: false });
  });
});

describe("the files that carry the list", () => {
  it("is the same list in Export all, the Practice Debates file and the per-table export", async () => {
    const db = await seeded();
    const expected = (await exportOwnJudgeHireRows(db, "a", 100)).rows;
    expect(PRACTICE_DEBATES_PARTS).toContain(JUDGE_HIRE_REQUESTS_KEY);
    const all = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    expect(all.moreSavedWork.judgeHireRequests).toEqual(expected);
    const practice = JSON.parse((await exportOwnPracticeDebates(db, "a", NOW)).body);
    expect(practice.moreSavedWork.judgeHireRequests).toEqual(expected);

    const one = await exportOwnSqlTool(db, "a", JUDGE_HIRE_REQUESTS_KEY, NOW);
    expect(one!.filename).toBe("moreSavedWork-judgehirerequests-2026-12-13.json");
    const body = JSON.parse(one!.body);
    expect(Object.keys(body)).toEqual(["exportedAt", "moreSavedWork", "moreSavedWorkTruncated"]);
    expect(body.moreSavedWork).toEqual({ judgeHireRequests: expected });
    expect(body.moreSavedWorkTruncated).toEqual([]);
  });

  it("flags a cut-off list in Export all, the Practice Debates file and the per-table export", async () => {
    const db = await seeded();
    expect(JSON.parse((await exportAllOwnSavedData(db, "a", NOW, 2)).body).moreSavedWorkTruncated).toContain(JUDGE_HIRE_REQUESTS_KEY);
    expect(JSON.parse((await exportOwnPracticeDebates(db, "a", NOW, 2)).body).moreSavedWorkTruncated).toContain(JUDGE_HIRE_REQUESTS_KEY);
    expect(JSON.parse((await exportOwnSqlTool(db, "a", JUDGE_HIRE_REQUESTS_KEY, NOW, 2))!.body).moreSavedWorkTruncated).toEqual([JUDGE_HIRE_REQUESTS_KEY]);
  });
});

describe("Restore", () => {
  it("skips the hire requests with a reason and leaves the live rows alone", async () => {
    const db = await seeded();
    const file = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    file.moreSavedWork.judgeHireRequests[0].status = "declined";
    const parsed = parseRestoreFile(file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const groups = parsed.moreSavedWork.filter((group) => group.key === JUDGE_HIRE_REQUESTS_KEY);
    const { restored, skipped } = await restoreOwnSqlTools(db, "a", groups, NOW);
    expect(restored).toEqual({});
    expect(skipped).toEqual([
      {
        kind: "moreSavedWork",
        title: "Judge hire requests · 3 rows",
        reason: "Restore doesn't bring these back; hire requests are sent and answered in the Judge Pool.",
      },
    ]);
    const [live] = await db.select().from(judgeHireRequests).where(sql`id = 'h1'`);
    expect(live.status).toBe("accepted");
  });
});
