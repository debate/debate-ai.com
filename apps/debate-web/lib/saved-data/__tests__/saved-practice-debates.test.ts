/**
 * @fileoverview The Practice Debates account download
 * (`exportOwnPracticeDebates`, `?export=practiceDebates`) against in-memory
 * SQLite: one file with drill sets, online debates, topic notes, rebuttal
 * drills and both practice-board listings, owner-scoped, each list identical
 * to Download everything's, cut-off lists flagged, and Restore bringing the
 * drill sets back while the rest stay in the file.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { debateChallenges, judgePoolListings, practiceProfiles, rebuttalDrills, savedDrillSets, topicNotes, user } from "../../database/schema";
import { exportAllOwnSavedData, exportOwnPracticeDebates, PRACTICE_DEBATES_PARTS } from "../saved-data-items";
import { parseRestoreFile, restoreOwnSavedData } from "../saved-data-restore";

const NOW = new Date("2026-12-12T12:00:00.000Z");
const at = (minutesAgo: number) => new Date(NOW.getTime() - minutesAgo * 60_000);

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b"), row("c"), row("d")]);
  return db;
}

const drillSet = (roundId: string) => JSON.stringify({ roundId, sideKey: "aff", drills: [{ kind: "overview", rowIndex: null, prompt: `drill ${roundId}`, difficulty: "easy" }] });

async function seeded() {
  const db = await freshDb();
  await db.insert(savedDrillSets).values([
    { userId: "a", clientId: "1", data: drillSet("1"), updatedAt: at(30) },
    { userId: "a", clientId: "2", data: drillSet("2"), updatedAt: at(20) },
    { userId: "b", clientId: "9", data: drillSet("theirs") },
  ]);
  await db.insert(debateChallenges).values([
    { id: "c1", challengerId: "a", opponentId: "b", opponentKind: "user", format: "pf", topic: "Resolved: mine", challengerSide: "aff", status: "active", createdAt: at(10), updatedAt: at(10) },
    { id: "x1", challengerId: "b", opponentId: "c", opponentKind: "user", format: "pf", topic: "Resolved: not yours", challengerSide: "aff", status: "active", createdAt: at(5), updatedAt: at(5) },
  ]);
  await db.insert(topicNotes).values([
    { id: "n1", topicKey: "k", topicText: "Tariffs", format: "Policy", source: "2025-26 Policy", userId: "a", kind: "evidence", title: "Heg good", body: "", createdAt: at(8) },
    { id: "n2", topicKey: "k", topicText: "Tariffs", format: "Policy", source: "2025-26 Policy", userId: "b", kind: "evidence", title: "Their note", body: "", createdAt: at(7) },
  ]);
  await db.insert(rebuttalDrills).values([
    { id: "r1", playlistId: "pf-classics", videoId: "v1", format: "pf", topic: "Harvard Finals", creatorId: "a", creatorSide: "aff", createdAt: at(6), updatedAt: at(6) },
    { id: "r2", playlistId: "pf-classics", videoId: "v2", format: "pf", topic: "Their drill", creatorId: "b", creatorSide: "aff", createdAt: at(4), updatedAt: at(4) },
  ]);
  await db.insert(practiceProfiles).values([{ userId: "a", asCompetitor: true, asJudge: false, preferences: JSON.stringify({ note: "Weekends only" }), updatedAt: at(3) }]);
  await db.insert(judgePoolListings).values([
    { userId: "b", active: true, weekends: "[]", states: "[]", canTravel: false, formats: "[]", philosophy: "Not your listing", updatedAt: at(2) },
  ]);
  return db;
}

describe("exportOwnPracticeDebates", () => {
  it("holds every Practice Debates list of the caller and nobody else's", async () => {
    const db = await seeded();
    const { filename, body } = await exportOwnPracticeDebates(db, "a", NOW);
    expect(filename).toBe("debate-ai-practice-debates-2026-12-12.json");
    const file = JSON.parse(body);
    expect(file.exportedAt).toBe(NOW.toISOString());
    expect(file.drills).toHaveLength(2);
    expect(file.onlineDebates.map((d: { id: string }) => d.id)).toEqual(["c1"]);
    expect(file.moreSavedWork.topicNotes.map((n: { id: string }) => n.id)).toEqual(["n1"]);
    expect(file.moreSavedWork.rebuttalDrills.map((d: { id: string }) => d.id)).toEqual(["r1"]);
    expect(file.moreSavedWork.practiceProfile).toHaveLength(1);
    expect(file.moreSavedWork.judgePoolListing).toEqual([]);
    expect(file.truncated).toEqual([]);
    expect(file.moreSavedWorkTruncated).toEqual([]);
    for (const secret of ["theirs", "not yours", "Their note", "Their drill", "Not your listing"]) expect(body).not.toContain(secret);
  });

  it("names exactly the parts PRACTICE_DEBATES_PARTS promises", async () => {
    const file = JSON.parse((await exportOwnPracticeDebates(await seeded(), "a", NOW)).body);
    const parts = [...Object.keys(file), ...Object.keys(file.moreSavedWork)].filter((key) => (PRACTICE_DEBATES_PARTS as readonly string[]).includes(key));
    expect(parts.sort()).toEqual([...PRACTICE_DEBATES_PARTS].sort());
  });

  it("matches Download everything's lists for the same parts", async () => {
    const db = await seeded();
    const own = JSON.parse((await exportOwnPracticeDebates(db, "a", NOW)).body);
    const all = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    expect(own.drills).toEqual(all.drills);
    expect(own.onlineDebates).toEqual(all.onlineDebates);
    for (const key of ["topicNotes", "rebuttalDrills", "practiceProfile", "judgePoolListing"]) expect(own.moreSavedWork[key], key).toEqual(all.moreSavedWork[key]);
  });

  it("flags cut-off lists", async () => {
    const db = await seeded();
    await db.insert(topicNotes).values({ id: "n3", topicKey: "k", topicText: "Tariffs", format: "Policy", source: "2025-26 Policy", userId: "a", kind: "evidence", title: "More", body: "", createdAt: at(1) });
    await db.insert(debateChallenges).values({ id: "c2", challengerId: "a", opponentId: null, opponentKind: "ai", format: "pf", topic: "Resolved: two", challengerSide: "neg", status: "active", createdAt: at(1), updatedAt: at(1) });
    const file = JSON.parse((await exportOwnPracticeDebates(db, "a", NOW, 1)).body);
    expect(file.drills).toHaveLength(1);
    expect(file.limitPerKind).toBe(1);
    expect(file.truncated).toEqual(["drills", "onlineDebates"]);
    expect(file.moreSavedWorkTruncated).toEqual(["topicNotes"]);
  });

  it("still gives a file to someone with nothing saved", async () => {
    const file = JSON.parse((await exportOwnPracticeDebates(await seeded(), "d", NOW)).body);
    expect(file).toMatchObject({ drills: [], onlineDebates: [], truncated: [], moreSavedWork: { topicNotes: [], rebuttalDrills: [], practiceProfile: [], judgePoolListing: [] } });
  });

  it("restores the drill sets into another account and leaves the rest in the file", async () => {
    const db = await seeded();
    const parsed = parseRestoreFile(JSON.parse((await exportOwnPracticeDebates(db, "a", NOW)).body));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.entries.map((entry) => entry.kind)).toEqual(["drills", "drills"]);
    await restoreOwnSavedData(db, "d", parsed.entries, { now: NOW, moreSavedWork: parsed.moreSavedWork });
    const restored = await db.select().from(savedDrillSets);
    expect(restored.filter((row) => row.userId === "d").map((row) => row.clientId).sort()).toEqual(["1", "2"]);
    expect(await db.select().from(topicNotes)).toHaveLength(2);
    expect(await db.select().from(rebuttalDrills)).toHaveLength(2);
    expect(await db.select().from(practiceProfiles)).toHaveLength(1);
  });
});
