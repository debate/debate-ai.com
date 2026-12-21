/**
 * @fileoverview Every verb of `/api/practice-partners` (the board, `/profile`,
 * `/match`, `/challenges` and `/challenges/[challengeId]`) answers `503 busy`
 * (with `Retry-After`), not 401, when the session lookup itself fails — and
 * saves no profile, sends or moves no challenge and notifies nobody. A real
 * sign-out still answers 401.
 */

import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
const session: { userId: string | null; lookupFails: boolean } = { userId: "ana", lookupFails: false };

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
}));
vi.mock("@/lib/env", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/env")>()),
  getEnv: (name: string) => (name === "BETTER_AUTH_SECRET" ? "test-secret" : undefined),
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

const board = await import("@/app/api/practice-partners/route");
const profileRoute = await import("@/app/api/practice-partners/profile/route");
const matchRoute = await import("@/app/api/practice-partners/match/route");
const challenges = await import("@/app/api/practice-partners/challenges/route");
const challengeById = await import("@/app/api/practice-partners/challenges/[challengeId]/route");

const CHALLENGE_ID = "11111111-1111-4111-8111-111111111111";
const request = (path: string, method: string, body?: unknown) =>
  new NextRequest(`https://debate-ai.com/api/practice-partners${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const profileBody = {
  asCompetitor: true,
  asJudge: false,
  asCoach: false,
  seeksCoach: false,
  coachingDetails: "",
  formats: ["pf"],
  styles: [],
  speed: "conversational",
  level: "novice",
  availability: "weekends",
  note: "",
};

const calls: Array<[string, () => Promise<Response>]> = [
  ["GET practice-partners", () => board.GET()],
  ["PUT practice-partners/profile", () => profileRoute.PUT(request("/profile", "PUT", profileBody))],
  ["POST practice-partners/match", () => matchRoute.POST(request("/match", "POST", {}))],
  [
    "POST practice-partners/challenges",
    () => challenges.POST(request("/challenges", "POST", { opponentId: "ben", format: "pf", topic: "Resolved: test" })),
  ],
  [
    "PATCH practice-partners/challenges/[challengeId]",
    () =>
      challengeById.PATCH(request(`/challenges/${CHALLENGE_ID}`, "PATCH", { action: "accept" }), {
        params: Promise.resolve({ challengeId: CHALLENGE_ID }),
      }),
  ],
];

describe("practice partners when the session lookup fails", () => {
  beforeEach(async () => {
    session.userId = "ana";
    session.lookupFails = false;
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db
      .insert(schema.user)
      .values(["ana", "ben"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    await db.insert(schema.practiceProfiles).values({
      userId: "ben",
      asCompetitor: true,
      asJudge: false,
      preferences: JSON.stringify(profileBody),
      updatedAt: now,
    });
    await db.insert(schema.practiceChallenges).values({
      id: CHALLENGE_ID,
      challengerId: "ben",
      opponentId: "ana",
      judgeId: null,
      judgeStatus: null,
      status: "pending",
      format: "pf",
      topic: "Resolved: test",
      message: "",
      proposedAt: null,
      roomId: "practice-11111111",
      createdAt: now,
      updatedAt: now,
    });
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

  it("serves the board to a signed-in viewer", async () => {
    const res = await board.GET();
    expect(res.status).toBe(200);
    expect((await res.json()).viewer.id).toBe("ana");
  });

  it("saves, sends, moves and notifies nothing while the lookup fails", async () => {
    session.lookupFails = true;
    for (const [, call] of calls) expect((await call()).status).toBe(503);
    const profiles = await db.select().from(schema.practiceProfiles);
    expect(profiles.map((row) => row.userId)).toEqual(["ben"]);
    const rows = await db.select().from(schema.practiceChallenges);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: CHALLENGE_ID, status: "pending" });
    expect(await db.select().from(schema.notifications)).toEqual([]);
  });
});
