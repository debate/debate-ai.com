/**
 * @fileoverview Export all's Practice Partners challenges
 * (`saved-practice-challenges.ts`) against in-memory SQLite: only challenges
 * the caller is in, each as the board shows it to them (their seat, names
 * only, the other debater anonymous until accepted, no room code), oldest
 * first with a cap, a missing table read as nothing saved, the same list in
 * Export all and the Practice Debates file, and Restore skipping it.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { practiceChallenges, user } from "../../database/schema";
import { exportAllOwnSavedData, exportOwnPracticeDebates, exportOwnSqlTool } from "../saved-data-items";
import { parseRestoreFile, restoreOwnSqlTools } from "../saved-data-restore";
import {
  PRACTICE_CHALLENGES_KEY,
  exportOwnPracticeChallengeRows,
  isMissingPracticeChallengesTable,
} from "../saved-practice-challenges";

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

const challenge = (id: string, fields: Partial<typeof practiceChallenges.$inferInsert>, minutesAgo: number) => ({
  id,
  challengerId: "a",
  opponentId: "b",
  format: "pf",
  topic: `Topic ${id}`,
  message: "",
  roomId: `room-${id}`,
  createdAt: at(minutesAgo),
  updatedAt: at(minutesAgo),
  ...fields,
});

async function seeded() {
  const db = await freshDb();
  await db.insert(practiceChallenges).values([
    // Accepted, with a confirmed judge: everyone by name.
    challenge("p1", { status: "accepted", judgeId: "c", judgeStatus: "confirmed", message: "Good luck!", proposedAt: at(-60) }, 50),
    // Pending, sent by Ben to Ada: Ada sees herself and an anonymous match.
    challenge("p2", { challengerId: "b", opponentId: "a", status: "pending" }, 40),
    // Ada judges an accepted round between Ben and Cy.
    challenge("p3", { challengerId: "b", opponentId: "c", status: "accepted", judgeId: "a", judgeStatus: "invited" }, 30),
    // Declined: stays anonymous.
    challenge("p4", { opponentId: "d", status: "declined" }, 20),
    // Not Ada's.
    challenge("x1", { challengerId: "c", opponentId: "d", status: "accepted", topic: "Not yours" }, 10),
  ]);
  return db;
}

describe("isMissingPracticeChallengesTable", () => {
  it("recognises the missing table, also wrapped in a cause", () => {
    expect(isMissingPracticeChallengesTable(new Error("no such table: practice_challenges"))).toBe(true);
    expect(isMissingPracticeChallengesTable({ message: "failed", cause: new Error('no such table: "practice_challenges"') })).toBe(true);
  });

  it("ignores other errors and other tables", () => {
    expect(isMissingPracticeChallengesTable(new Error("no such table: practice_profiles"))).toBe(false);
    expect(isMissingPracticeChallengesTable(new Error("database is locked"))).toBe(false);
    expect(isMissingPracticeChallengesTable(null)).toBe(false);
  });
});

describe("exportOwnPracticeChallengeRows", () => {
  it("lists every challenge the caller is in, in any seat, oldest first, never anyone else's", async () => {
    const { rows, truncated } = await exportOwnPracticeChallengeRows(await seeded(), "a", 100);
    expect(rows.map((row) => [row.id, row.role])).toEqual([
      ["p1", "challenger"],
      ["p2", "opponent"],
      ["p3", "judge"],
      ["p4", "challenger"],
    ]);
    expect(truncated).toBe(false);
    expect(JSON.stringify(rows)).not.toContain("Not yours");
  });

  it("shows people as the board does: names once accepted, the other debater anonymous before", async () => {
    const { rows } = await exportOwnPracticeChallengeRows(await seeded(), "a", 100);
    const byId = new Map(rows.map((row) => [row.id, row]));
    expect(byId.get("p1")).toEqual({
      id: "p1",
      role: "challenger",
      status: "accepted",
      challenger: "Ada",
      opponent: "Ben",
      judge: "Cy",
      judgeStatus: "confirmed",
      format: "pf",
      topic: "Topic p1",
      message: "Good luck!",
      proposedAt: at(-60).toISOString(),
      createdAt: at(50).toISOString(),
      updatedAt: at(50).toISOString(),
    });
    expect(byId.get("p2")).toMatchObject({ challenger: "Your practice match", opponent: "Ada", judge: null, judgeStatus: null, proposedAt: null });
    expect(byId.get("p3")).toMatchObject({ challenger: "Ben", opponent: "Cy", judge: "Ada", judgeStatus: "invited" });
    expect(byId.get("p4")).toMatchObject({ challenger: "Ada", opponent: "Your practice match", status: "declined" });
  });

  it("never carries account ids, emails or the room code", async () => {
    const body = JSON.stringify((await exportOwnPracticeChallengeRows(await seeded(), "a", 100)).rows);
    expect(body).not.toContain("@example.com");
    expect(body).not.toContain("room-");
    expect(body).not.toMatch(/"(challengerId|opponentId|judgeId|roomId)"/);
    // Dee is only on a declined challenge, so her name stays hidden.
    expect(body).not.toContain("Dee");
  });

  it("stops at the cap and flags the cut-off list", async () => {
    const { rows, truncated } = await exportOwnPracticeChallengeRows(await seeded(), "a", 2);
    expect(rows.map((row) => row.id)).toEqual(["p1", "p2"]);
    expect(truncated).toBe(true);
    const exact = await exportOwnPracticeChallengeRows(await seeded(), "a", 4);
    expect(exact.truncated).toBe(false);
  });

  it("answers an empty list for someone in no challenge, and when the table doesn't exist", async () => {
    expect(await exportOwnPracticeChallengeRows(await freshDb(), "a", 100)).toEqual({ rows: [], truncated: false });
    const db = await freshDb();
    await db.run(sql`DROP TABLE practice_challenges`);
    expect(await exportOwnPracticeChallengeRows(db, "a", 100)).toEqual({ rows: [], truncated: false });
  });
});

describe("the files that carry the list", () => {
  it("is the same list in Export all, the Practice Debates file and the per-table export", async () => {
    const db = await seeded();
    const expected = (await exportOwnPracticeChallengeRows(db, "a", 100)).rows;
    const all = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    expect(all.moreSavedWork.practiceChallenges).toEqual(expected);
    const practice = JSON.parse((await exportOwnPracticeDebates(db, "a", NOW)).body);
    expect(practice.moreSavedWork.practiceChallenges).toEqual(expected);

    const one = await exportOwnSqlTool(db, "a", PRACTICE_CHALLENGES_KEY, NOW);
    expect(one!.filename).toBe("moreSavedWork-practicechallenges-2026-12-13.json");
    const body = JSON.parse(one!.body);
    expect(Object.keys(body)).toEqual(["exportedAt", "moreSavedWork", "moreSavedWorkTruncated"]);
    expect(body.moreSavedWork).toEqual({ practiceChallenges: expected });
    expect(body.moreSavedWorkTruncated).toEqual([]);
  });

  it("flags a cut-off list in Export all and the Practice Debates file", async () => {
    const db = await seeded();
    expect(JSON.parse((await exportAllOwnSavedData(db, "a", NOW, 3)).body).moreSavedWorkTruncated).toContain(PRACTICE_CHALLENGES_KEY);
    expect(JSON.parse((await exportOwnPracticeDebates(db, "a", NOW, 3)).body).moreSavedWorkTruncated).toContain(PRACTICE_CHALLENGES_KEY);
  });
});

describe("Restore", () => {
  it("skips the challenges with a reason and leaves the live rows alone", async () => {
    const db = await seeded();
    const file = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    file.moreSavedWork.practiceChallenges[0].status = "cancelled";
    const parsed = parseRestoreFile(file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const groups = parsed.moreSavedWork.filter((group) => group.key === PRACTICE_CHALLENGES_KEY);
    const { restored, skipped } = await restoreOwnSqlTools(db, "a", groups, NOW);
    expect(restored).toEqual({});
    expect(skipped).toEqual([
      {
        kind: "moreSavedWork",
        title: "Practice partner challenges · 4 rows",
        reason: "Restore doesn't bring these back; challenges are made and answered on the Practice Debates board.",
      },
    ]);
    const [live] = await db.select().from(practiceChallenges).where(sql`id = 'p1'`);
    expect(live.status).toBe("accepted");
  });
});
