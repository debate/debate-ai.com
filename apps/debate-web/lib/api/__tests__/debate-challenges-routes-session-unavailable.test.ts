/**
 * @fileoverview Every verb of `/api/debate-challenges` (the board `GET`, the
 * send `POST`, and `/[challengeId]` `GET` / `PATCH`) answers `503 busy` (with
 * `Retry-After`), not 401, when the session lookup itself fails — and sends,
 * moves or settles no challenge, runs no AI turn and notifies nobody. A real
 * sign-out still answers 401.
 */

import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { resetEnsuredDebateChallengeTables } from "@/lib/debate-challenges/ensure-tables";

let db: ReturnType<typeof drizzle<typeof schema>>;
const session: { userId: string | null; lookupFails: boolean } = { userId: "alice", lookupFails: false };
const model = vi.fn(async () => "The AI's speech: their harms are speculative and outweighed.");

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
}));
vi.mock("@/lib/auth/session", () => {
  class SessionUnavailableError extends Error {
    constructor() {
      super("Could not look up the session; try again shortly.");
      this.name = "SessionUnavailableError";
    }
  }
  return {
    getUserIdOrUnavailable: async () => {
      if (session.lookupFails) throw new SessionUnavailableError();
      return session.userId;
    },
  };
});
vi.mock("@/lib/debate-challenges/ai", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/debate-challenges/ai")>();
  return { ...real, challengeTextGenerator: () => model };
});

const board = await import("@/app/api/debate-challenges/route");
const byId = await import("@/app/api/debate-challenges/[challengeId]/route");

const TOPIC = "Resolved: The United States federal government should ban hyperscale data centers.";
const SPEECH = "Contention one: the resolution prevents real harms, and here is why that outweighs.";
let challengeId = "";

const request = (path: string, method: string, body?: unknown) =>
  new NextRequest(`https://debate-ai.com/api/debate-challenges${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const params = () => ({ params: Promise.resolve({ challengeId }) });

const calls: Array<[string, () => Promise<Response>]> = [
  ["GET debate-challenges", () => board.GET(request("", "GET"))],
  [
    "POST debate-challenges",
    () => board.POST(request("", "POST", { opponentId: "ai", aiLevel: "novice", format: "pf", topic: TOPIC, side: "aff", speech: SPEECH })),
  ],
  ["GET debate-challenges/[challengeId]", () => byId.GET(request(`/${challengeId}`, "GET"), params())],
  ["PATCH debate-challenges/[challengeId]", () => byId.PATCH(request(`/${challengeId}`, "PATCH", { action: "cancel" }), params())],
];

describe("Online Challenges when the session lookup fails", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-10T12:00:00Z"));
    session.userId = "alice";
    session.lookupFails = false;
    model.mockClear();
    resetEnsuredDebateChallengeTables();
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db
      .insert(schema.user)
      .values(["alice", "bob"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    // Alice challenges Bob while the lookup works, so there is a round to move.
    const sent = await board.POST(request("", "POST", { opponentId: "bob", format: "pf", topic: TOPIC, side: "aff", speech: SPEECH }));
    expect(sent.status).toBe(201);
    challengeId = (await sent.json()).challenge.id;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(calls)("%s answers 503 busy with Retry-After", async (_name, call) => {
    session.lookupFails = true;
    const res = await call();
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBeTruthy();
    expect((await res.json()).busy).toBe(true);
  });

  it.each(calls)("%s still answers 401 when signed out", async (_name, call) => {
    session.userId = null;
    expect((await call()).status).toBe(401);
  });

  it("serves the board to a signed-in debater", async () => {
    const res = await board.GET(request("", "GET"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.challenges.map((c: { id: string }) => c.id)).toEqual([challengeId]);
  });

  it("sends, moves and notifies nothing and runs no AI turn while the lookup fails", async () => {
    const notesBefore = await db.select().from(schema.notifications);
    session.lookupFails = true;
    for (const [, call] of calls) expect((await call()).status).toBe(503);
    const rows = await db.select().from(schema.debateChallenges);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: challengeId, status: "pending", opponentId: "bob" });
    expect(await db.select().from(schema.notifications)).toEqual(notesBefore);
    expect(model).not.toHaveBeenCalled();
  });
});
