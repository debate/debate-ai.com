/**
 * @fileoverview `/api/debate-challenges` against a real SQLite database, with
 * the model calls stubbed: a player-vs-player round from challenge to judged
 * result, a round against the AI, forfeits on a missed response window, and
 * collecting XP once.
 */

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { DEBATE_CHALLENGES_DDL, resetEnsuredDebateChallengeTables } from "@/lib/debate-challenges/ensure-tables";
import { buildChallengeOpenHref } from "@debate-ai/practice-rounds/src/debate-challenges/links";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = "alice";
/** What the stubbed model answers: a judge JSON when asked to judge, else a speech. */
let modelOnline = true;
let judgeWinner: "aff" | "neg" = "neg";

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({ getUserIdOrUnavailable: async () => signedInAs }));
vi.mock("@/lib/debate-challenges/ai", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/debate-challenges/ai")>();
  return {
    ...real,
    challengeTextGenerator: () => async (prompt: string) => {
      if (!modelOnline) return null;
      if (prompt.includes('"winner"')) return JSON.stringify({ winner: judgeWinner, reason: "Better weighing on the key clash." });
      return "The AI's speech: the other side's harms are speculative and outweighed by our impacts.";
    },
  };
});

const { GET, POST } = await import("@/app/api/debate-challenges/route");
const { GET: GET_ONE, PATCH } = await import("@/app/api/debate-challenges/[challengeId]/route");

const SPEECH = "Contention one: the resolution prevents real harms, and here is why that outweighs.";

async function as<T>(userId: string | null, call: () => Promise<Response>): Promise<{ status: number; body: T }> {
  signedInAs = userId;
  const res = await call();
  return { status: res.status, body: (await res.json()) as T };
}

const board = (userId: string | null) =>
  as<Record<string, any>>(userId, () => GET(new Request("https://d.ebate.app/api/debate-challenges") as never));
const send = (userId: string, body: unknown) =>
  as<Record<string, any>>(userId, () =>
    POST(new Request("https://d.ebate.app/api/debate-challenges", { method: "POST", body: JSON.stringify(body) }) as never),
  );
const act = (userId: string, id: string, body: unknown) =>
  as<Record<string, any>>(userId, () =>
    PATCH(new Request(`https://d.ebate.app/api/debate-challenges/${id}`, { method: "PATCH", body: JSON.stringify(body) }) as never, {
      params: Promise.resolve({ challengeId: id }),
    }),
  );

const one = (userId: string | null, id: string) =>
  as<Record<string, any>>(userId, () =>
    GET_ONE(new Request(`https://d.ebate.app/api/debate-challenges/${id}`) as never, {
      params: Promise.resolve({ challengeId: id }),
    }),
  );

const TOPIC = "Resolved: The United States federal government should ban hyperscale data centers.";

describe("/api/debate-challenges", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-10T12:00:00Z"));
    modelOnline = true;
    judgeWinner = "neg";
    resetEnsuredDebateChallengeTables();
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(
      ["alice", "bob", "guest"].map((id) => ({
        id,
        name: id === "alice" ? "Alice" : id === "bob" ? "Bob" : "Guest",
        email: `${id}@example.com`,
        isAnonymous: id === "guest",
        createdAt: now,
        updatedAt: now,
      })),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("is account-only", async () => {
    expect((await board(null)).status).toBe(401);
  });

  it("runs a player-vs-player round from challenge to the judge's decision, notifying each turn", async () => {
    const sent = await send("alice", { opponentId: "bob", format: "pf", topic: TOPIC, side: "aff", speech: SPEECH });
    expect(sent.status).toBe(201);
    const id = sent.body.challenge.id as string;
    expect(sent.body.challenge).toMatchObject({ status: "pending", turnId: "bob", viewerSide: "aff" });

    const bobBoard = await board("bob");
    expect(bobBoard.body.challenges[0]).toMatchObject({ id, viewerSide: "neg", moves: ["speak", "decline"] });

    expect((await act("alice", id, { action: "speak", text: SPEECH })).status).toBe(409);
    expect((await act("bob", id, { action: "speak", text: SPEECH })).body.challenge.status).toBe("active");
    await act("alice", id, { action: "speak", text: SPEECH });
    const last = await act("bob", id, { action: "speak", text: SPEECH });
    // The fourth speech goes straight to the judge.
    expect(last.body.challenge).toMatchObject({ status: "complete", winnerSide: "neg", decisionMethod: "judge" });
    expect(last.body.challenge.decision).toContain("weighing");

    const notes = await db.select().from(schema.notifications);
    // Every notice opens this challenge on the board, not the bare board.
    expect(buildChallengeOpenHref(id)).toBe(`/practice/debates?section=challenges&challenge=${encodeURIComponent(id)}`);
    expect(notes.every((note) => note.type === "debate_challenge" && note.link === buildChallengeOpenHref(id))).toBe(true);
    // Bob: the challenge, Alice's rebuttal, his win. Alice: each of Bob's two
    // speeches before the last, then the decision.
    expect(notes.map((note) => note.userId).sort()).toEqual(["alice", "alice", "alice", "bob", "bob", "bob"]);

    const bobAfter = await board("bob");
    expect(bobAfter.body.stats).toMatchObject({ wins: 1, losses: 0, nextBoost: 1.5 });
    expect(bobAfter.body.trophies.find((t: { id: string }) => t.id === "first-win").earned).toBe(true);
    expect(bobAfter.body.challenges[0].reward).toMatchObject({ xp: 60, won: true, claimed: false });
    expect(bobAfter.body.challenges[0].moves).toEqual(["claim"]);
  });

  it("lets each debater collect a round's XP once", async () => {
    const sent = await send("alice", { opponentId: "bob", format: "ld", topic: TOPIC, side: "neg" });
    const id = sent.body.challenge.id as string;
    await act("bob", id, { action: "speak", text: SPEECH });
    await act("alice", id, { action: "concede" });

    const first = await act("bob", id, { action: "claim" });
    expect(first.status).toBe(200);
    expect(first.body.challenge.reward).toMatchObject({ claimed: true });
    expect((await act("bob", id, { action: "claim" })).status).toBe(409);
    // Alice conceded, but finishing still pays the round.
    expect((await act("alice", id, { action: "claim" })).status).toBe(200);
  });

  it("plays the AI's speeches as soon as it is the AI's turn, then judges", async () => {
    judgeWinner = "aff";
    const sent = await send("alice", { opponentId: "ai", aiLevel: "champion", format: "policy", topic: TOPIC, side: "aff", speech: SPEECH });
    const id = sent.body.challenge.id as string;
    expect(sent.body.challenge).toMatchObject({ status: "active", turnId: "alice", vsAi: true, aiLevel: "champion" });
    expect(sent.body.challenge.speeches).toHaveLength(2);
    expect(sent.body.challenge.opponent.name).toBe("AI opponent (Champion)");

    const done = await act("alice", id, { action: "speak", text: SPEECH });
    expect(done.body.challenge).toMatchObject({ status: "complete", winnerSide: "aff" });
    const after = await board("alice");
    expect(after.body.trophies.find((t: { id: string }) => t.id === "beat-the-ai").earned).toBe(true);
    // Only Alice hears about it (the AI is never notified), linked to this challenge.
    const notes = await db.select().from(schema.notifications);
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.every((note) => note.userId === "alice" && note.link === buildChallengeOpenHref(id))).toBe(true);
  });

  it("retries the AI on the next board read when the model was down", async () => {
    modelOnline = false;
    const sent = await send("alice", { opponentId: "ai", format: "pf", topic: TOPIC, side: "aff", speech: SPEECH });
    expect(sent.body.challenge).toMatchObject({ status: "pending", turnId: "ai" });
    modelOnline = true;
    expect((await board("alice")).body.challenges[0]).toMatchObject({ status: "active", turnId: "alice" });
  });

  it("forfeits a round whose response window ran out, and expires an unanswered one", async () => {
    const live = await send("alice", { opponentId: "bob", format: "pf", topic: TOPIC, side: "aff", speech: SPEECH });
    await act("bob", live.body.challenge.id, { action: "speak", text: SPEECH });
    const ignored = await send("bob", { opponentId: "alice", format: "ld", topic: TOPIC, side: "neg" });

    vi.setSystemTime(new Date("2026-11-13T12:00:01Z"));
    const after = await board("alice");
    const byId = new Map(after.body.challenges.map((c: { id: string }) => [c.id, c]));
    expect(byId.get(live.body.challenge.id)).toMatchObject({ status: "complete", winnerSide: "neg", decisionMethod: "forfeit" });
    expect(byId.get(ignored.body.challenge.id)).toMatchObject({ status: "expired", winnerSide: null });
    // Losing on time pays nothing.
    expect((byId.get(live.body.challenge.id) as { reward: { xp: number } }).reward.xp).toBe(0);
    // The forfeit notices link to the forfeited round.
    const notes = await db.select().from(schema.notifications);
    const forfeitNotes = notes.filter((note) => note.title.includes("forfeit") || note.title.includes("ran out of time"));
    expect(forfeitNotes.map((note) => note.userId).sort()).toEqual(["alice", "bob"]);
    expect(forfeitNotes.every((note) => note.link === buildChallengeOpenHref(live.body.challenge.id))).toBe(true);
  });

  it("refuses self-challenges, guests, unknown players and duplicate challenges", async () => {
    const body = { format: "pf", topic: TOPIC, side: "neg" };
    expect((await send("alice", { ...body, opponentId: "alice" })).status).toBe(400);
    expect((await send("alice", { ...body, opponentId: "guest" })).status).toBe(404);
    expect((await send("alice", { ...body, opponentId: "nobody" })).status).toBe(404);
    expect((await send("guest", { ...body, opponentId: "alice" })).status).toBe(403);
    expect((await send("alice", { ...body, opponentId: "bob" })).status).toBe(201);
    expect((await send("alice", { ...body, opponentId: "bob" })).status).toBe(409);
    expect((await send("alice", { ...body, opponentId: "bob", side: "aff" })).status).toBe(409);
  });

  it("hides a challenge from anyone not debating in it", async () => {
    const sent = await send("alice", { opponentId: "bob", format: "pf", topic: TOPIC, side: "neg" });
    expect((await act("guest", sent.body.challenge.id, { action: "decline" })).status).toBe(404);
    expect((await one("guest", sent.body.challenge.id)).status).toBe(404);
  });

  it("answers one challenge to its debaters, with the board's reward while the board holds it", async () => {
    const sent = await send("alice", { opponentId: "bob", format: "ld", topic: TOPIC, side: "neg" });
    const id = sent.body.challenge.id as string;
    await act("bob", id, { action: "speak", text: SPEECH });
    await act("alice", id, { action: "concede" });

    const bob = await one("bob", id);
    expect(bob.status).toBe(200);
    expect(bob.body.challenge).toMatchObject({ id, status: "complete", viewerSide: "aff", moves: ["claim"] });
    expect(bob.body.challenge.reward).toMatchObject({ won: true, claimed: false });
    expect((await one("alice", id)).body.challenge).toMatchObject({ id, viewerSide: "neg" });
  });

  it("refuses signed-out readers, malformed ids and unknown challenges", async () => {
    const sent = await send("alice", { opponentId: "bob", format: "pf", topic: TOPIC, side: "neg" });
    expect((await one(null, sent.body.challenge.id)).status).toBe(401);
    expect((await one("alice", "  ")).status).toBe(400);
    expect((await one("alice", "x".repeat(500))).status).toBe(400);
    expect((await one("alice", "00000000-0000-4000-8000-000000000000")).status).toBe(404);
  });

  it("settles an overdue round when it is read by id", async () => {
    const live = await send("alice", { opponentId: "bob", format: "pf", topic: TOPIC, side: "aff", speech: SPEECH });
    const id = live.body.challenge.id as string;
    await act("bob", id, { action: "speak", text: SPEECH });
    vi.setSystemTime(new Date("2026-11-13T12:00:01Z"));
    expect((await one("alice", id)).body.challenge).toMatchObject({ status: "complete", decisionMethod: "forfeit", winnerSide: "neg" });
    const [row] = await db.select().from(schema.debateChallenges);
    expect(row.status).toBe("complete");
  });

  it("answers a round older than the board's newest 200 without a reward to claim", async () => {
    const sent = await send("alice", { opponentId: "bob", format: "ld", topic: TOPIC, side: "neg" });
    const id = sent.body.challenge.id as string;
    await act("bob", id, { action: "speak", text: SPEECH });
    await act("alice", id, { action: "concede" });

    const later = new Date("2026-11-11T12:00:00Z");
    await db.insert(schema.debateChallenges).values(
      Array.from({ length: 200 }, (_, i) => ({
        id: `newer-${i}`,
        challengerId: "bob",
        opponentKind: "ai",
        aiLevel: "novice",
        format: "pf",
        topic: TOPIC,
        challengerSide: "aff",
        status: "cancelled",
        createdAt: later,
        updatedAt: later,
      })),
    );
    expect((await board("bob")).body.challenges.some((c: { id: string }) => c.id === id)).toBe(false);

    const bob = await one("bob", id);
    expect(bob.status).toBe(200);
    expect(bob.body.challenge).toMatchObject({ id, status: "complete", reward: null, moves: [] });
  });
});

describe("DEBATE_CHALLENGES_DDL", () => {
  it("creates the same columns as the schema", async () => {
    const fromSchema = await freshSchemaClient();
    const fromDdl = createClient({ url: ":memory:" });
    await fromDdl.execute(`CREATE TABLE "user" ("id" text PRIMARY KEY NOT NULL)`);
    for (const statement of DEBATE_CHALLENGES_DDL) await fromDdl.execute(statement);
    const columns = async (client: typeof fromDdl) =>
      (await client.execute(`PRAGMA table_info("debate_challenges")`)).rows.map((row) => [
        row.name,
        String(row.type).toLowerCase(),
        row.notnull,
        row.pk,
      ]);
    expect(await columns(fromDdl)).toEqual(await columns(fromSchema));
  });
});
