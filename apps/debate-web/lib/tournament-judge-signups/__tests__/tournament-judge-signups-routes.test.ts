/**
 * @fileoverview `/api/tournament-judge-signups` against a real SQLite database.
 */

import { drizzle } from "drizzle-orm/libsql";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import {
  TOURNAMENT_JUDGE_SIGNUPS_DDL,
  resetEnsuredTournamentJudgeSignupTables,
} from "@/lib/tournament-judge-signups/ensure-tables";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = "alice";

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
}));
vi.mock("@/lib/auth/session", () => ({
  getSessionOrUnavailable: async () =>
    signedInAs
      ? { session: { id: "s", userId: signedInAs, expiresAt: new Date() }, user: { id: signedInAs, name: signedInAs, email: `${signedInAs}@example.com` } }
      : null,
}));

const route = await import("@/app/api/tournament-judge-signups/route");

async function as(userId: string | null, call: () => Promise<Response>) {
  signedInAs = userId;
  const res = await call();
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

describe("tournament judge signup DDL", () => {
  it("matches schema.ts columns", async () => {
    const client = await freshSchemaClient();
    const local = drizzle(client, { schema });
    for (const statement of TOURNAMENT_JUDGE_SIGNUPS_DDL) await local.run(statement as never);
    const signups = (await local.all(`PRAGMA table_info("tournament_judge_signups")` as never)) as { name: string }[];
    const needs = (await local.all(`PRAGMA table_info("tournament_judge_needs")` as never)) as { name: string }[];
    expect(signups.map((c) => c.name).sort()).toEqual(
      ["created_at", "formats", "id", "name", "note", "paid", "school", "tourn_id", "tourn_name", "updated_at", "user_id", "volunteer"].sort(),
    );
    expect(needs.map((c) => c.name).sort()).toEqual(
      ["created_at", "event", "id", "judges_needed", "kind", "note", "offer", "school", "tourn_id", "tourn_name", "updated_at", "user_id"].sort(),
    );
  });
});

describe("/api/tournament-judge-signups", () => {
  beforeEach(async () => {
    // The signup below names a weekend, and one already past isn't listed in
    // the Judge Pool, so the clock stays before it.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T12:00:00Z") });
    resetEnsuredTournamentJudgeSignupTables();
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(
      ["alice", "bob", "guest"].map((id) => ({
        id,
        name: id.charAt(0).toUpperCase() + id.slice(1),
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

  it("lets a signed-out visitor read the board and refuses writes", async () => {
    const board = await as(null, () => route.GET(new Request("https://d.ebate.app/api/tournament-judge-signups?tournId=42420") as never));
    expect(board.status).toBe(200);
    expect(board.body.signedIn).toBe(false);
    expect(board.body.signups).toEqual([]);
    const write = await as(null, () =>
      route.POST(
        new Request("https://d.ebate.app/api/tournament-judge-signups", {
          method: "POST",
          body: JSON.stringify({ kind: "signup", tournId: 42420, volunteer: true }),
        }) as never,
      ),
    );
    expect(write.status).toBe(401);
  });

  it("saves a volunteer signup, lists it without email, and stores a school need", async () => {
    const signup = await as("alice", () =>
      route.POST(
        new Request("https://d.ebate.app/api/tournament-judge-signups", {
          method: "POST",
          body: JSON.stringify({
            kind: "signup",
            tournId: 42420,
            tournName: "WASDL",
            volunteer: true,
            paid: true,
            school: "Fairfax",
            formats: ["ld", "policy"],
            note: "Can judge Saturday",
            weekend: "2026-12-26",
            state: "VA",
          }),
        }) as never,
      ),
    );
    expect(signup.status).toBe(200);
    expect(signup.body.signup).toMatchObject({ name: "Alice", school: "Fairfax", volunteer: true, paid: true });
    expect(JSON.stringify(signup.body)).not.toContain("@example.com");

    const need = await as("bob", () =>
      route.POST(
        new Request("https://d.ebate.app/api/tournament-judge-signups", {
          method: "POST",
          body: JSON.stringify({
            kind: "need",
            tournId: 42420,
            tournName: "WASDL",
            school: "Madison",
            event: "Novice LD",
            judgesNeeded: 2,
            needKind: "paid",
            offer: "$200",
            note: "Two entries",
          }),
        }) as never,
      ),
    );
    expect(need.status).toBe(200);
    expect(need.body.need).toMatchObject({ school: "Madison", judgesNeeded: 2, kind: "paid" });

    const board = await as("alice", () => route.GET(new Request("https://d.ebate.app/api/tournament-judge-signups?tournId=42420") as never));
    expect(board.body.signups).toHaveLength(1);
    expect(board.body.needs).toHaveLength(1);
    expect(board.body.mine.school).toBe("Fairfax");
    expect(JSON.stringify(board.body)).not.toContain("@example.com");

    const listing = await db.select().from(schema.judgePoolListings);
    expect(listing).toHaveLength(1);
    expect(listing[0]?.userId).toBe("alice");
  });

  it("refuses guest accounts", async () => {
    const res = await as("guest", () =>
      route.POST(
        new Request("https://d.ebate.app/api/tournament-judge-signups", {
          method: "POST",
          body: JSON.stringify({ kind: "signup", tournId: 42420, volunteer: true, formats: ["ld"], state: "VA", weekend: "2026-12-26" }),
        }) as never,
      ),
    );
    expect(res.status).toBe(403);
  });
});
