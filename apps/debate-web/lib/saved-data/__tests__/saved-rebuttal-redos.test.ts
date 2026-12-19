/**
 * @fileoverview Export all's Rebuttal Redos (`saved-rebuttal-redos.ts`) against
 * in-memory SQLite: every redo the caller judges, only sent redos they are the
 * debater of (by account or an unclaimed email, never claimed by the export),
 * each as the board shows it (their side, names only, no ids, emails, round
 * keys or recording keys), oldest first with a cap, a missing table read as
 * nothing saved, the same list in Export all, the Practice Debates file and
 * the per-table export, and Restore skipping it.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { rebuttalRedos, user } from "../../database/schema";
import { exportAllOwnSavedData, exportOwnPracticeDebates, exportOwnSqlTool, PRACTICE_DEBATES_PARTS } from "../saved-data-items";
import { parseRestoreFile, restoreOwnSqlTools } from "../saved-data-restore";
import {
  DELETED_ACCOUNT_NAME,
  exportOwnRebuttalRedoRows,
  isMissingRebuttalRedoTable,
  REBUTTAL_REDOS_KEY,
} from "../saved-rebuttal-redos";

const NOW = new Date("2026-12-13T12:00:00.000Z");
const at = (minutesAgo: number) => new Date(NOW.getTime() - minutesAgo * 60_000);

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string, name: string, extra: Partial<typeof user.$inferInsert> = {}) => ({
    id,
    name,
    email: `${id}@example.com`,
    createdAt: new Date("2024-09-01"),
    updatedAt: new Date("2024-09-01"),
    ...extra,
  });
  await db.insert(user).values([row("a", "Ada", { email: "Ada@Example.com" }), row("b", "Ben"), row("c", "Cy"), row("d", "Dee")]);
  return db;
}

const redo = (id: string, fields: Partial<typeof rebuttalRedos.$inferInsert>, minutesAgo: number) => ({
  id,
  roundKey: `${fields.judgeId ?? "b"}:round-1`,
  roundTitle: `Round ${id}`,
  format: "policy",
  judgeId: "b",
  studentEmail: "ada@example.com",
  studentId: "a",
  side: "neg",
  speech: "2NR",
  status: "assigned",
  createdAt: at(minutesAgo),
  updatedAt: at(minutesAgo),
  ...fields,
});

async function seeded() {
  const db = await freshDb();
  await db.insert(rebuttalRedos).values([
    // Ben judged Ada; reviewed, with a recording.
    redo(
      "r1",
      {
        status: "reviewed",
        aiInstructions: "Collapse to one DA.",
        judgeInstructions: "Slow down on the impact calc.",
        submissionText: "Outline: DA outweighs.",
        audioKey: "rebuttal-redos/r1/take",
        submittedAt: at(55),
        dueAt: at(-60),
        feedback: "Much cleaner.",
        rating: 4,
        reviewedAt: at(54),
      },
      60,
    ),
    // Ada judges Cy: a draft she hasn't sent yet (hers as judge, so it's in).
    redo("r2", { judgeId: "a", studentEmail: "cy@example.com", studentId: "c", status: "draft" }, 50),
    // Ben's draft for Ada: Ada can't see it yet.
    redo("r3", { status: "draft", roundTitle: "Hidden draft" }, 45),
    // Ben skipped Ada's redo: Ada can't see it.
    redo("r4", { status: "skipped", roundTitle: "Hidden skip" }, 44),
    // Dee assigned a redo to Ada's email before it was linked to her account (mixed case on the round).
    redo("r5", { judgeId: "d", studentId: null, studentEmail: "ADA@example.com" }, 40),
    // Ada judges someone with no account yet.
    redo("r6", { judgeId: "a", studentId: null, studentEmail: "newbie@school.org", status: "assigned" }, 30),
    // Not Ada's.
    redo("x1", { judgeId: "c", studentId: "d", studentEmail: "dee@example.com", roundTitle: "Not yours", judgeInstructions: "secret" }, 10),
  ]);
  return db;
}

describe("isMissingRebuttalRedoTable", () => {
  it("recognises the missing table, also wrapped in a cause", () => {
    expect(isMissingRebuttalRedoTable(new Error("no such table: rebuttal_redos"))).toBe(true);
    expect(isMissingRebuttalRedoTable({ message: "failed", cause: new Error('no such table: "rebuttal_redos"') })).toBe(true);
  });

  it("ignores other errors and other tables", () => {
    expect(isMissingRebuttalRedoTable(new Error("no such table: rebuttal_drills"))).toBe(false);
    expect(isMissingRebuttalRedoTable(new Error("database is locked"))).toBe(false);
    expect(isMissingRebuttalRedoTable(null)).toBe(false);
  });
});

describe("exportOwnRebuttalRedoRows", () => {
  it("lists what the caller judges and the redos sent to them, oldest first, never anyone else's", async () => {
    const { rows, truncated } = await exportOwnRebuttalRedoRows(await seeded(), "a", 100);
    expect(rows.map((row) => [row.id, row.role, row.status])).toEqual([
      ["r1", "student", "reviewed"],
      ["r2", "judge", "draft"],
      ["r5", "student", "assigned"],
      ["r6", "judge", "assigned"],
    ]);
    expect(truncated).toBe(false);
    const body = JSON.stringify(rows);
    expect(body).not.toContain("Not yours");
    expect(body).not.toContain("secret");
  });

  it("leaves out drafts and skipped redos the caller is only the debater of, as the board does", async () => {
    const body = JSON.stringify((await exportOwnRebuttalRedoRows(await seeded(), "a", 100)).rows);
    expect(body).not.toContain("Hidden draft");
    expect(body).not.toContain("Hidden skip");
  });

  it("shows each redo as the board does, both people by name, with the fiat points it paid", async () => {
    const { rows } = await exportOwnRebuttalRedoRows(await seeded(), "a", 100);
    expect(rows[0]).toEqual({
      id: "r1",
      role: "student",
      status: "reviewed",
      roundTitle: "Round r1",
      format: "policy",
      side: "neg",
      speech: "2NR",
      judge: "Ben",
      student: "Ada",
      aiInstructions: "Collapse to one DA.",
      judgeInstructions: "Slow down on the impact calc.",
      timeLimitSeconds: 300,
      submissionText: "Outline: DA outweighs.",
      hasAudio: true,
      feedback: "Much cleaner.",
      rating: 4,
      // Turned in (10) on time (5) and rated 4 stars (4 × 5).
      fiatPoints: 35,
      dueAt: at(-60).toISOString(),
      submittedAt: at(55).toISOString(),
      reviewedAt: at(54).toISOString(),
      createdAt: at(60).toISOString(),
      updatedAt: at(60).toISOString(),
    });
    expect(rows.find((row) => row.id === "r2")).toMatchObject({ judge: "Ada", student: "Cy", hasAudio: false, fiatPoints: 0, rating: null, dueAt: "" });
    // A debater without an account reads as the board names them: the email's local part.
    expect(rows.find((row) => row.id === "r6")).toMatchObject({ judge: "Ada", student: "newbie" });
  });

  it("never carries account ids, emails, round keys or recording keys", async () => {
    const body = JSON.stringify((await exportOwnRebuttalRedoRows(await seeded(), "a", 100)).rows);
    expect(body).not.toMatch(/@/);
    expect(body).not.toMatch(/"(judgeId|studentId|studentEmail|roundKey|audioKey)"/);
    expect(body).not.toContain("round-1");
    expect(body).not.toContain("rebuttal-redos/");
  });

  it("reads an unclaimed redo by email without claiming it", async () => {
    const db = await seeded();
    await exportOwnRebuttalRedoRows(db, "a", 100);
    const [r5] = await db.select().from(rebuttalRedos).where(sql`id = 'r5'`);
    expect(r5.studentId).toBeNull();
  });

  it("never matches an anonymous account by email", async () => {
    const db = await seeded();
    await db.run(sql`UPDATE user SET is_anonymous = 1 WHERE id = 'a'`);
    const { rows } = await exportOwnRebuttalRedoRows(db, "a", 100);
    expect(rows.map((row) => row.id)).not.toContain("r5");
  });

  it("names a judge whose account is gone with a placeholder", async () => {
    const db = await seeded();
    // The cascade would drop the row with its account; switch it off to leave a redo naming a missing account.
    await db.run(sql`PRAGMA foreign_keys = OFF`);
    await db.run(sql`DELETE FROM user WHERE id = 'd'`);
    const after = await exportOwnRebuttalRedoRows(db, "a", 100);
    expect(after.rows.find((row) => row.id === "r5")).toMatchObject({ judge: DELETED_ACCOUNT_NAME, student: "ADA" });
  });

  it("stops at the cap and flags the cut-off list", async () => {
    const { rows, truncated } = await exportOwnRebuttalRedoRows(await seeded(), "a", 2);
    expect(rows.map((row) => row.id)).toEqual(["r1", "r2"]);
    expect(truncated).toBe(true);
    expect((await exportOwnRebuttalRedoRows(await seeded(), "a", 4)).truncated).toBe(false);
  });

  it("answers an empty list for someone with no redos, and when the table doesn't exist", async () => {
    expect(await exportOwnRebuttalRedoRows(await freshDb(), "a", 100)).toEqual({ rows: [], truncated: false });
    const db = await freshDb();
    await db.run(sql`DROP TABLE rebuttal_redos`);
    expect(await exportOwnRebuttalRedoRows(db, "a", 100)).toEqual({ rows: [], truncated: false });
  });
});

describe("the files that carry the list", () => {
  it("is the same list in Export all, the Practice Debates file and the per-table export", async () => {
    const db = await seeded();
    const expected = (await exportOwnRebuttalRedoRows(db, "a", 100)).rows;
    expect(PRACTICE_DEBATES_PARTS).toContain(REBUTTAL_REDOS_KEY);
    const all = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    expect(all.moreSavedWork.rebuttalRedos).toEqual(expected);
    const practice = JSON.parse((await exportOwnPracticeDebates(db, "a", NOW)).body);
    expect(practice.moreSavedWork.rebuttalRedos).toEqual(expected);

    const one = await exportOwnSqlTool(db, "a", REBUTTAL_REDOS_KEY, NOW);
    expect(one!.filename).toBe("moreSavedWork-rebuttalredos-2026-12-13.json");
    const body = JSON.parse(one!.body);
    expect(Object.keys(body)).toEqual(["exportedAt", "moreSavedWork", "moreSavedWorkTruncated"]);
    expect(body.moreSavedWork).toEqual({ rebuttalRedos: expected });
    expect(body.moreSavedWorkTruncated).toEqual([]);
  });

  it("flags a cut-off list in Export all, the Practice Debates file and the per-table export", async () => {
    const db = await seeded();
    expect(JSON.parse((await exportAllOwnSavedData(db, "a", NOW, 2)).body).moreSavedWorkTruncated).toContain(REBUTTAL_REDOS_KEY);
    expect(JSON.parse((await exportOwnPracticeDebates(db, "a", NOW, 2)).body).moreSavedWorkTruncated).toContain(REBUTTAL_REDOS_KEY);
    expect(JSON.parse((await exportOwnSqlTool(db, "a", REBUTTAL_REDOS_KEY, NOW, 2))!.body).moreSavedWorkTruncated).toEqual([REBUTTAL_REDOS_KEY]);
  });
});

describe("Restore", () => {
  it("skips the redos with a reason and leaves the live rows alone", async () => {
    const db = await seeded();
    const file = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    file.moreSavedWork.rebuttalRedos[0].feedback = "Changed in the file";
    const parsed = parseRestoreFile(file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const groups = parsed.moreSavedWork.filter((group) => group.key === REBUTTAL_REDOS_KEY);
    const { restored, skipped } = await restoreOwnSqlTools(db, "a", groups, NOW);
    expect(restored).toEqual({});
    expect(skipped).toEqual([
      {
        kind: "moreSavedWork",
        title: "Rebuttal redos · 4 rows",
        reason: "Restore doesn't bring these back; redos are assigned, turned in and reviewed on the Rebuttal Redos board.",
      },
    ]);
    const [live] = await db.select().from(rebuttalRedos).where(sql`id = 'r1'`);
    expect(live.feedback).toBe("Much cleaner.");
  });
});
