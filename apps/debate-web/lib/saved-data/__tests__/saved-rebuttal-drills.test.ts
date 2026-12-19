/**
 * @fileoverview Settings → More saved work → Rebuttal drills: titles from
 * either seat, counts and Manage pages over drills a user started or joined,
 * exports that keep only the caller's seat, the missing-table fallback, and
 * how Export all, the per-table Export, the summary and Restore treat drills.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { rebuttalDrills, user } from "../../database/schema";
import { REBUTTAL_DRILLS_LINK } from "../../rebuttal-drills/store";
import { loadOwnSavedData } from "../saved-data";
import { exportAllOwnSavedData, exportOwnSqlTool } from "../saved-data-items";
import { restoreOwnSqlTools } from "../saved-data-restore";
import {
  REBUTTAL_DRILL_TITLE_MAX,
  REBUTTAL_DRILLS_KEY,
  REBUTTAL_DRILLS_TOOL,
  countOwnRebuttalDrills,
  exportOwnRebuttalDrill,
  exportOwnRebuttalDrills,
  isMissingRebuttalDrillsTable,
  listOwnRebuttalDrillsPage,
  rebuttalDrillExportRow,
  rebuttalDrillSide,
  rebuttalDrillTitle,
} from "../saved-rebuttal-drills";

const NOW = new Date("2026-12-06T12:00:00.000Z");

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b"), row("c")]);
  return db;
}

/** A database whose `rebuttal_drills` table was never created (the board was never opened). */
async function dbWithoutDrillsTable() {
  const db = await freshDb();
  await db.run(sql`DROP TABLE rebuttal_drills`);
  return db;
}

type DrillInsert = typeof rebuttalDrills.$inferInsert;

const drill = (id: string, creatorId: string, minutesAgo: number, extra: Partial<DrillInsert> = {}): DrillInsert => ({
  id,
  playlistId: "pf-classics",
  videoId: `vid-${id}`,
  format: "pf",
  topic: `Round ${id}`,
  creatorId,
  creatorSide: "aff",
  createdAt: new Date(NOW.getTime() - minutesAgo * 60_000),
  updatedAt: new Date(NOW.getTime() - minutesAgo * 60_000),
  ...extra,
});

const base = { format: "pf", topic: "Harvard Finals", creatorId: "a", creatorSide: "aff", status: "writing", winnerSide: null, partnerKind: "user" };

describe("rebuttal drill titles", () => {
  it("names the caller's own side, whichever seat they hold", () => {
    expect(rebuttalDrillSide({ creatorId: "a", creatorSide: "neg" }, "a")).toBe("neg");
    expect(rebuttalDrillSide({ creatorId: "a", creatorSide: "neg" }, "b")).toBe("aff");
    expect(rebuttalDrillTitle(base, "a")).toBe("Public Forum: Harvard Finals · Aff · Writing");
    expect(rebuttalDrillTitle(base, "b")).toBe("Public Forum: Harvard Finals · Neg · Writing");
  });

  it("says Won or Lost from the caller's side once judged, and marks drills against the AI", () => {
    const judged = { ...base, status: "complete", winnerSide: "neg" };
    expect(rebuttalDrillTitle(judged, "b")).toBe("Public Forum: Harvard Finals · Neg · Won");
    expect(rebuttalDrillTitle(judged, "a")).toBe("Public Forum: Harvard Finals · Aff · Lost");
    expect(rebuttalDrillTitle({ ...judged, winnerSide: null }, "a")).toBe("Public Forum: Harvard Finals · Aff · Complete");
    expect(rebuttalDrillTitle({ ...base, partnerKind: "ai" }, "a")).toBe("Public Forum: Harvard Finals · Aff · Writing vs AI");
    expect(rebuttalDrillTitle({ ...base, status: "waiting", partnerKind: "none" }, "a")).toBe("Public Forum: Harvard Finals · Aff · Waiting for a partner");
    expect(rebuttalDrillTitle({ ...base, status: "cancelled" }, "a")).toBe("Public Forum: Harvard Finals · Aff · Cancelled");
  });

  it("falls back for an unknown format or a blank topic, and clips long titles", () => {
    expect(rebuttalDrillTitle({ ...base, format: "oxford", topic: "  " }, "a")).toBe("oxford · Aff · Writing");
    const long = rebuttalDrillTitle({ ...base, topic: "x".repeat(200) }, "a");
    expect(long).toHaveLength(REBUTTAL_DRILL_TITLE_MAX);
    expect(long.endsWith("…")).toBe(true);
  });

  it("opens the drills board the drill routes notify with", () => {
    expect(REBUTTAL_DRILLS_TOOL.href).toBe(REBUTTAL_DRILLS_LINK);
  });
});

describe("rebuttal drill exports keep only the caller's seat", () => {
  const row = {
    ...drill("d1", "a", 1),
    partnerId: "b",
    partnerKind: "user",
    status: "complete",
    creatorText: "Starter rebuttal",
    partnerText: "Partner rebuttal",
    creatorCoachUses: 2,
    partnerCoachUses: 1,
    winnerSide: "aff",
    decision: "Aff wins on weighing.",
    completedAt: NOW,
  } as schema.RebuttalDrillRow;

  it("gives the starter their text and coach uses", () => {
    const out = rebuttalDrillExportRow(row, "a");
    expect(out).toMatchObject({ id: "d1", startedByYou: true, yourSide: "aff", yourText: "Starter rebuttal", yourCoachUses: 2, winnerSide: "aff", completedAt: NOW.toISOString() });
    expect(JSON.stringify(out)).not.toContain("Partner rebuttal");
  });

  it("gives the partner theirs, and never the other debater's id", () => {
    const out = rebuttalDrillExportRow(row, "b");
    expect(out).toMatchObject({ startedByYou: false, yourSide: "neg", yourText: "Partner rebuttal", yourCoachUses: 1 });
    expect(JSON.stringify(out)).not.toContain("Starter rebuttal");
    expect(out).not.toHaveProperty("creatorId");
    expect(out).not.toHaveProperty("partnerId");
  });
});

describe("rebuttal drill reads", () => {
  it("counts and lists drills on either seat, most recently updated first, never other people's", async () => {
    const db = await freshDb();
    await db.insert(rebuttalDrills).values([
      drill("started", "a", 30, { partnerId: "b", partnerKind: "user" }),
      drill("joined", "b", 10, { partnerId: "a", partnerKind: "user" }),
      drill("theirs", "b", 5, { partnerId: "c", partnerKind: "user" }),
    ]);
    expect(await countOwnRebuttalDrills(db, "a")).toBe(2);
    const page = await listOwnRebuttalDrillsPage(db, "a", 10);
    expect(page.items.map((i) => i.id)).toEqual(["joined", "started"]);
    expect(page).toMatchObject({ hasMore: false, deletable: false });
    expect(page.items[0]).toMatchObject({ title: "Public Forum: Round joined · Neg · Waiting for a partner", href: "/practice/debates?section=drills&rebuttalDrill=joined" });
    expect(page.items[1].href).toBe("/practice/debates?section=drills&rebuttalDrill=started");
  });

  it("encodes the drill id in each row's board link", async () => {
    const db = await freshDb();
    await db.insert(rebuttalDrills).values([drill("a&b c", "a", 1)]);
    const page = await listOwnRebuttalDrillsPage(db, "a", 10);
    expect(page.items[0].href).toBe("/practice/debates?section=drills&rebuttalDrill=a%26b%20c");
  });

  it("pages and searches by title", async () => {
    const db = await freshDb();
    await db.insert(rebuttalDrills).values([drill("d1", "a", 3), drill("d2", "a", 2), drill("d3", "a", 1)]);
    const first = await listOwnRebuttalDrillsPage(db, "a", 2);
    expect(first.items.map((i) => i.id)).toEqual(["d3", "d2"]);
    expect(first.hasMore).toBe(true);
    expect((await listOwnRebuttalDrillsPage(db, "a", 2, 2)).items.map((i) => i.id)).toEqual(["d1"]);
    expect((await listOwnRebuttalDrillsPage(db, "a", 10, 0, " ROUND D2 ")).items.map((i) => i.id)).toEqual(["d2"]);
  });

  it("exports one drill or all of them, owner-scoped, oldest first, with truncation", async () => {
    const db = await freshDb();
    await db.insert(rebuttalDrills).values([drill("d1", "a", 3), drill("d2", "a", 2), drill("x1", "b", 1)]);
    const one = await exportOwnRebuttalDrill(db, "a", "d1", NOW);
    expect(one!.filename).toBe("moreSavedWork-rebuttaldrills-d1.json");
    expect(JSON.parse(one!.body).moreSavedWork.rebuttalDrills).toMatchObject([{ id: "d1" }]);
    expect(await exportOwnRebuttalDrill(db, "a", "x1", NOW)).toBeNull();
    const all = JSON.parse((await exportOwnRebuttalDrills(db, "a", NOW, 10)).body);
    expect(all.moreSavedWork.rebuttalDrills.map((d: { id: string }) => d.id)).toEqual(["d1", "d2"]);
    expect(all.moreSavedWorkTruncated).toEqual([]);
    const capped = JSON.parse((await exportOwnRebuttalDrills(db, "a", NOW, 1)).body);
    expect(capped.moreSavedWork.rebuttalDrills).toHaveLength(1);
    expect(capped.moreSavedWorkTruncated).toEqual([REBUTTAL_DRILLS_KEY]);
  });

  it("recognises the missing-table error, including wrapped in a cause, and nothing else", () => {
    expect(isMissingRebuttalDrillsTable(new Error("SQLITE_ERROR: no such table: rebuttal_drills"))).toBe(true);
    expect(isMissingRebuttalDrillsTable(new Error("Failed query", { cause: new Error("no such table: rebuttal_drills") }))).toBe(true);
    expect(isMissingRebuttalDrillsTable(new Error("no such table: topic_notes"))).toBe(false);
    expect(isMissingRebuttalDrillsTable("no such table: rebuttal_drills")).toBe(false);
  });

  it("answers nothing saved, rather than failing, before the table exists", async () => {
    const db = await dbWithoutDrillsTable();
    expect(await countOwnRebuttalDrills(db, "a")).toBe(0);
    expect(await listOwnRebuttalDrillsPage(db, "a", 10)).toEqual({ items: [], hasMore: false, deletable: false });
    expect(await exportOwnRebuttalDrill(db, "a", "d1")).toBeNull();
    expect(JSON.parse((await exportOwnRebuttalDrills(db, "a", NOW, 10)).body).moreSavedWork.rebuttalDrills).toEqual([]);
    const summary = await loadOwnSavedData(db, "a");
    expect(summary.sqlTools.some((t) => t.key === REBUTTAL_DRILLS_KEY)).toBe(false);
  });
});

describe("rebuttal drills in Settings → Saved to your account", () => {
  it("shows the caller's drills under More saved work, not restorable, and counts them in the total", async () => {
    const db = await freshDb();
    await db.insert(rebuttalDrills).values([drill("d1", "a", 2), drill("d2", "b", 1, { partnerId: "a", partnerKind: "user" }), drill("x1", "b", 1)]);
    const summary = await loadOwnSavedData(db, "a");
    expect(summary.sqlTools).toContainEqual({ key: REBUTTAL_DRILLS_KEY, label: "Rebuttal drills", href: "/practice/debates?section=drills", restorable: false, count: 2 });
    expect(summary.total).toBe(2);
  });

  it("puts them in Export all and the table's own Export", async () => {
    const db = await freshDb();
    await db.insert(rebuttalDrills).values([drill("d1", "a", 2), drill("x1", "b", 1)]);
    const archive = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    expect(archive.moreSavedWork.rebuttalDrills.map((d: { id: string }) => d.id)).toEqual(["d1"]);
    expect(archive.moreSavedWorkTruncated).toEqual([]);
    const own = await exportOwnSqlTool(db, "a", REBUTTAL_DRILLS_KEY, NOW);
    expect(JSON.parse(own!.body).moreSavedWork.rebuttalDrills.map((d: { id: string }) => d.id)).toEqual(["d1"]);
  });

  it("is skipped by Restore with a reason, leaving the account alone", async () => {
    const db = await freshDb();
    const { restored, skipped } = await restoreOwnSqlTools(db, "a", [{ key: REBUTTAL_DRILLS_KEY, rows: [{ id: "d1" }] }], NOW);
    expect(restored).toEqual({});
    expect(skipped).toEqual([{ kind: "moreSavedWork", title: "Rebuttal drills · 1 row", reason: "Restore doesn't bring these back yet; they stay in the file." }]);
    expect(await countOwnRebuttalDrills(db, "a")).toBe(0);
  });
});
