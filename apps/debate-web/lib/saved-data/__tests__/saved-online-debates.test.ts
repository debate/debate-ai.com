/**
 * @fileoverview Settings → Saved to your account → Online debates: titles from
 * either seat, Manage pages over challenges a user sent or received, exports
 * that keep only the caller's seat, the missing-table fallback, and how Export
 * all and Restore treat online debates.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { debateChallenges, user } from "../../database/schema";
import { buildChallengeOpenHref, CHALLENGE_LINK_PARAM } from "@debate-ai/practice-rounds/src/debate-challenges/links";
import { countOwnOnlineDebates, SAVED_DATA_KINDS } from "../saved-data";
import { exportAllOwnSavedData } from "../saved-data-items";
import { parseRestoreFile } from "../saved-data-restore";
import {
  ONLINE_DEBATE_TITLE_MAX,
  ONLINE_DEBATES_HREF,
  ONLINE_DEBATES_KEY,
  exportOwnOnlineDebate,
  exportOwnOnlineDebateRows,
  isMissingDebateChallengesTable,
  listOwnOnlineDebatesPage,
  onlineDebateExportRow,
  onlineDebateHref,
  onlineDebateSide,
  onlineDebateTitle,
} from "../saved-online-debates";

const NOW = new Date("2026-12-06T12:00:00.000Z");

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b"), row("c")]);
  return db;
}

type ChallengeInsert = typeof debateChallenges.$inferInsert;

const challenge = (id: string, challengerId: string, opponentId: string | null, minutesAgo: number, extra: Partial<ChallengeInsert> = {}): ChallengeInsert => ({
  id,
  challengerId,
  opponentId,
  opponentKind: opponentId ? "user" : "ai",
  format: "pf",
  topic: `Resolved: ${id}`,
  challengerSide: "aff",
  status: "active",
  createdAt: new Date(NOW.getTime() - minutesAgo * 60_000),
  updatedAt: new Date(NOW.getTime() - minutesAgo * 60_000),
  ...extra,
});

const base = { format: "pf", topic: "Resolved: tariffs", challengerId: "a", challengerSide: "aff", status: "active", winnerSide: null, opponentKind: "user" };

describe("online debate titles", () => {
  it("names the caller's own side, whichever seat they hold", () => {
    expect(onlineDebateSide({ challengerId: "a", challengerSide: "neg" }, "a")).toBe("neg");
    expect(onlineDebateSide({ challengerId: "a", challengerSide: "neg" }, "b")).toBe("aff");
    expect(onlineDebateTitle(base, "a")).toBe("Public Forum: Resolved: tariffs · Aff · In progress");
    expect(onlineDebateTitle(base, "b")).toBe("Public Forum: Resolved: tariffs · Neg · In progress");
  });

  it("says Won or Lost from the caller's side once decided, and marks debates against the AI", () => {
    const decided = { ...base, status: "complete", winnerSide: "neg" };
    expect(onlineDebateTitle(decided, "b")).toBe("Public Forum: Resolved: tariffs · Neg · Won");
    expect(onlineDebateTitle(decided, "a")).toBe("Public Forum: Resolved: tariffs · Aff · Lost");
    expect(onlineDebateTitle({ ...decided, winnerSide: null }, "a")).toBe("Public Forum: Resolved: tariffs · Aff · Complete");
    expect(onlineDebateTitle({ ...base, opponentKind: "ai" }, "a")).toBe("Public Forum: Resolved: tariffs · Aff · In progress vs AI");
  });

  it("tells a sent challenge from a received one, and names closed ones", () => {
    expect(onlineDebateTitle({ ...base, status: "pending" }, "a")).toBe("Public Forum: Resolved: tariffs · Aff · Waiting for a reply");
    expect(onlineDebateTitle({ ...base, status: "pending" }, "b")).toBe("Public Forum: Resolved: tariffs · Neg · Challenge received");
    expect(onlineDebateTitle({ ...base, status: "judging" }, "a")).toContain("· Judging");
    expect(onlineDebateTitle({ ...base, status: "declined" }, "a")).toContain("· Declined");
    expect(onlineDebateTitle({ ...base, status: "cancelled" }, "a")).toContain("· Cancelled");
    expect(onlineDebateTitle({ ...base, status: "expired" }, "a")).toContain("· Expired");
  });

  it("falls back for an unknown format or a blank topic, and clips long titles", () => {
    expect(onlineDebateTitle({ ...base, format: "oxford", topic: "  " }, "a")).toBe("oxford · Aff · In progress");
    const long = onlineDebateTitle({ ...base, topic: "x".repeat(400) }, "a");
    expect(long).toHaveLength(ONLINE_DEBATE_TITLE_MAX);
    expect(long.endsWith("…")).toBe(true);
  });

  it("opens the same board the summary row links to", () => {
    expect(SAVED_DATA_KINDS.find((kind) => kind.key === ONLINE_DEBATES_KEY)?.href).toBe(ONLINE_DEBATES_HREF);
  });

  it("links one debate to its own challenge on that board, as its notifications do", () => {
    expect(onlineDebateHref("c1")).toBe(`${ONLINE_DEBATES_HREF}&${CHALLENGE_LINK_PARAM}=c1`);
    expect(onlineDebateHref("c1")).toBe(buildChallengeOpenHref("c1"));
    const odd = new URL(onlineDebateHref("a b&c=d/é"), "https://debate-ai.com");
    expect(odd.searchParams.get("section")).toBe("challenges");
    expect(odd.searchParams.get(CHALLENGE_LINK_PARAM)).toBe("a b&c=d/é");
    expect([...odd.searchParams.keys()]).toEqual(["section", CHALLENGE_LINK_PARAM]);
  });
});

describe("online debate exports keep only the caller's seat", () => {
  const speeches = JSON.stringify([
    { side: "aff", authorId: "a", text: "Challenger constructive", submittedAt: 100 },
    { side: "neg", authorId: "b", text: "Opponent constructive", submittedAt: 200 },
    { side: "aff", authorId: "a", text: "Challenger rebuttal", submittedAt: 300 },
  ]);
  const row = {
    ...challenge("c1", "a", "b", 1),
    note: "Good luck!",
    speeches,
    status: "complete",
    winnerSide: "aff",
    decisionMethod: "judge",
    decision: "Aff wins on weighing.",
    completedAt: NOW,
  } as typeof debateChallenges.$inferSelect;

  it("gives the challenger their speeches and note", () => {
    const out = onlineDebateExportRow(row, "a");
    expect(out).toMatchObject({ id: "c1", startedByYou: true, yourSide: "aff", note: "Good luck!", winnerSide: "aff", completedAt: NOW.toISOString() });
    expect(out.yourSpeeches).toEqual([
      { side: "aff", text: "Challenger constructive", submittedAt: 100 },
      { side: "aff", text: "Challenger rebuttal", submittedAt: 300 },
    ]);
    expect(JSON.stringify(out)).not.toContain("Opponent constructive");
  });

  it("gives the opponent theirs, never the other debater's id, speeches or note", () => {
    const out = onlineDebateExportRow(row, "b");
    expect(out).toMatchObject({ startedByYou: false, yourSide: "neg", note: "" });
    expect(out.yourSpeeches).toEqual([{ side: "neg", text: "Opponent constructive", submittedAt: 200 }]);
    expect(JSON.stringify(out)).not.toContain("Challenger");
    expect(out).not.toHaveProperty("challengerId");
    expect(out).not.toHaveProperty("opponentId");
    expect(out).not.toHaveProperty("speeches");
  });

  it("reads malformed speech JSON as no speeches", () => {
    expect(onlineDebateExportRow({ ...row, speeches: "not json" }, "a").yourSpeeches).toEqual([]);
    expect(onlineDebateExportRow({ ...row, speeches: '{"a":1}' }, "a").yourSpeeches).toEqual([]);
    expect(onlineDebateExportRow({ ...row, speeches: '[null, {"authorId":"a"}, {"authorId":"a","text":"ok","submittedAt":"x"}]' }, "a").yourSpeeches).toEqual([
      { side: "", text: "ok", submittedAt: null },
    ]);
  });
});

describe("online debate reads", () => {
  it("lists challenges on either seat, most recently updated first, never other people's", async () => {
    const db = await freshDb();
    await db.insert(debateChallenges).values([
      challenge("sent", "a", "b", 30),
      challenge("received", "b", "a", 10, { status: "pending" }),
      challenge("theirs", "b", "c", 5),
    ]);
    const page = await listOwnOnlineDebatesPage(db, "a", 10);
    expect(page.items.map((i) => i.id)).toEqual(["received", "sent"]);
    expect(page).toMatchObject({ hasMore: false, deletable: false });
    expect(page.items[0]).toMatchObject({ title: "Public Forum: Resolved: received · Neg · Challenge received", href: onlineDebateHref("received") });
    expect(page.items[1].href).toBe(`${ONLINE_DEBATES_HREF}&challenge=sent`);
    expect(page.items).toHaveLength(await countOwnOnlineDebates(db, "a"));
  });

  it("pages and searches by title", async () => {
    const db = await freshDb();
    await db.insert(debateChallenges).values([challenge("c1", "a", null, 3), challenge("c2", "a", null, 2), challenge("c3", "a", null, 1)]);
    const first = await listOwnOnlineDebatesPage(db, "a", 2);
    expect(first.items.map((i) => i.id)).toEqual(["c3", "c2"]);
    expect(first.hasMore).toBe(true);
    expect((await listOwnOnlineDebatesPage(db, "a", 2, 2)).items.map((i) => i.id)).toEqual(["c1"]);
    const searched = await listOwnOnlineDebatesPage(db, "a", 10, 0, " RESOLVED: C2 ");
    expect(searched.items.map((i) => i.id)).toEqual(["c2"]);
    // A searched row keeps its own challenge link.
    expect(searched.items[0].href).toBe(onlineDebateHref("c2"));
    expect((await listOwnOnlineDebatesPage(db, "a", 10, 0, "vs ai")).items).toHaveLength(3);
  });

  it("exports one challenge or all of them, owner-scoped, oldest first, with truncation", async () => {
    const db = await freshDb();
    await db.insert(debateChallenges).values([challenge("c1", "a", "b", 3), challenge("c2", "b", "a", 2), challenge("x1", "b", "c", 1)]);
    const one = await exportOwnOnlineDebate(db, "a", "c1", NOW);
    expect(one!.filename).toBe("onlineDebates-c1.json");
    expect(JSON.parse(one!.body)).toMatchObject({ exportedAt: NOW.toISOString(), onlineDebates: [{ id: "c1", yourSide: "aff" }] });
    expect(await exportOwnOnlineDebate(db, "a", "x1", NOW)).toBeNull();
    const all = await exportOwnOnlineDebateRows(db, "a", 10);
    expect(all.rows.map((r) => r.id)).toEqual(["c1", "c2"]);
    expect(all.truncated).toBe(false);
    const capped = await exportOwnOnlineDebateRows(db, "a", 1);
    expect(capped).toMatchObject({ rows: [{ id: "c1" }], truncated: true });
  });

  it("recognises the missing-table error, including wrapped in a cause, and nothing else", () => {
    expect(isMissingDebateChallengesTable(new Error("SQLITE_ERROR: no such table: debate_challenges"))).toBe(true);
    expect(isMissingDebateChallengesTable(new Error("Failed query", { cause: new Error("no such table: debate_challenges") }))).toBe(true);
    expect(isMissingDebateChallengesTable(new Error("no such table: rebuttal_drills"))).toBe(false);
    expect(isMissingDebateChallengesTable("no such table: debate_challenges")).toBe(false);
  });

  it("answers nothing saved, rather than failing, when the table can't be read", async () => {
    const db = await freshDb();
    // The schema guard has already run in this isolate, so the table stays missing once dropped.
    await listOwnOnlineDebatesPage(db, "a", 1);
    await db.run(sql`DROP TABLE debate_challenges`);
    expect(await listOwnOnlineDebatesPage(db, "a", 10)).toEqual({ items: [], hasMore: false, deletable: false });
    expect(await listOwnOnlineDebatesPage(db, "a", 10, 0, "x")).toEqual({ items: [], hasMore: false, deletable: false });
    expect(await exportOwnOnlineDebate(db, "a", "c1")).toBeNull();
    expect(await exportOwnOnlineDebateRows(db, "a", 10)).toEqual({ rows: [], truncated: false });
    expect(JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body).onlineDebates).toEqual([]);
  });
});

describe("online debates in Export all and Restore", () => {
  it("puts the caller's debates in Export all under their own kind, marking truncation", async () => {
    const db = await freshDb();
    await db.insert(debateChallenges).values([challenge("c1", "a", "b", 3), challenge("c2", "b", "a", 2), challenge("x1", "b", "c", 1)]);
    const archive = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    expect(archive.onlineDebates.map((d: { id: string }) => d.id)).toEqual(["c1", "c2"]);
    expect(archive.truncated).toEqual([]);
    const capped = JSON.parse((await exportAllOwnSavedData(db, "a", NOW, 1)).body);
    expect(capped.onlineDebates).toHaveLength(1);
    expect(capped.truncated).toContain(ONLINE_DEBATES_KEY);
  });

  it("says a file of online debates can't be restored, and ignores them beside restorable work", () => {
    expect(parseRestoreFile({ exportedAt: NOW.toISOString(), onlineDebates: [{ id: "c1" }] })).toEqual({ ok: false, error: "Online debates can't be restored; they stay in the file." });
    expect(parseRestoreFile({ exportedAt: NOW.toISOString(), onlineDebates: [] })).toEqual({ ok: false, error: "This export file has nothing to restore." });
    const mixed = parseRestoreFile({ exportedAt: NOW.toISOString(), onlineDebates: [{ id: "c1" }], docs: [{ title: "Neg blocks" }] });
    expect(mixed).toMatchObject({ ok: true, entries: [{ kind: "docs" }] });
  });
});
