/**
 * @fileoverview Every verb of `/api/judge-ballots` (the list `GET`, `POST`,
 * `/account` `GET` and `/[id]` `PATCH`) answers `503 busy` (with
 * `Retry-After`), not "sign in", when the session lookup itself fails — and
 * stores, changes and forwards no ballot. A real sign-out is still told to
 * sign in.
 */

import { NextRequest } from "next/server";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
const session: { userId: string | null; lookupFails: boolean } = { userId: "judge", lookupFails: false };

vi.mock("@/lib/database/context", () => ({
  getCloudflareContext: () => undefined,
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
  const signedIn = () =>
    session.userId ? { user: { id: session.userId, email: `${session.userId}@example.com`, name: "Jo Judge" } } : null;
  return {
    // What the routes used before: a failed lookup looked like signed out.
    getSession: async () => (session.lookupFails ? null : signedIn()),
    getSessionOrUnavailable: async () => {
      if (session.lookupFails) throw new SessionUnavailableError();
      return signedIn();
    },
  };
});

const ballots = await import("@/app/api/judge-ballots/route");
const account = await import("@/app/api/judge-ballots/account/route");
const ballotById = await import("@/app/api/judge-ballots/[id]/route");

const BALLOT = {
  tournId: 7,
  event: "VCX",
  round: "3",
  aff: "Alpha AB",
  neg: "Beta CD",
  winner: "aff",
  rfd: "Aff won the link turn.",
  tabroomEmail: "judge@example.com",
  destination: "local",
};
const request = (path: string, method: string, body?: unknown, headers?: Record<string, string>) =>
  new NextRequest(`https://debate-ai.com/api/judge-ballots${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const list = () => ballots.GET(request("?tournId=7", "GET"));
const post = (body: unknown = BALLOT, headers?: Record<string, string>) => ballots.POST(request("", "POST", body, headers));
const patch = (id: string) =>
  ballotById.PATCH(request(`/${id}`, "PATCH", { winner: "neg" }), { params: Promise.resolve({ id }) });
const storedWinners = async () =>
  ((await db.all(sql`SELECT winner FROM judge_ballot`)) as Array<{ winner: string }>).map((row) => row.winner);

let ballotId: string;

describe("judge ballots when the session lookup fails", () => {
  // One database for the file: the ballot store creates its table once per isolate.
  beforeAll(async () => {
    db = drizzle(await freshSchemaClient(), { schema });
  });

  beforeEach(async () => {
    session.userId = "judge";
    session.lookupFails = false;
    const res = await post();
    expect(res.status).toBe(201);
    ballotId = (await res.json()).ballot.id;
    await db.run(sql`DELETE FROM judge_ballot WHERE id != ${ballotId}`);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const calls: Array<[string, () => Promise<Response>]> = [
    ["GET judge-ballots", list],
    ["POST judge-ballots", () => post()],
    ["GET judge-ballots/account", () => account.GET()],
    ["PATCH judge-ballots/[id]", () => patch(ballotId)],
  ];

  it.each(calls)("%s answers 503 busy with Retry-After", async (_name, call) => {
    session.lookupFails = true;
    const res = await call();
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBeTruthy();
    expect((await res.json()).busy).toBe(true);
  });

  it("stores, changes and forwards nothing while the lookup fails", async () => {
    vi.stubEnv("TABROOM_BALLOT_URL", "https://tabroom.test/ballots");
    const tabroom = vi.fn();
    vi.stubGlobal("fetch", tabroom);
    session.lookupFails = true;
    await post({ ...BALLOT, destination: "tabroom" }, { "x-tabroom-token": "tok" });
    await patch(ballotId);
    expect(tabroom).not.toHaveBeenCalled();
    expect(await storedWinners()).toEqual(["aff"]);
  });

  it("still tells a signed-out visitor to sign in", async () => {
    session.userId = null;
    for (const call of [list, () => post(), () => patch(ballotId)]) expect((await call()).status).toBe(401);
    const check = await account.GET();
    expect(check.status).toBe(200);
    expect((await check.json()).signedIn).toBe(false);
  });

  it("lists, checks and changes a signed-in judge's ballot", async () => {
    expect((await (await list()).json()).ballots.map((b: { id: string }) => b.id)).toEqual([ballotId]);
    expect(await (await account.GET()).json()).toMatchObject({ signedIn: true, email: "judge@example.com" });
    expect((await patch(ballotId)).status).toBe(200);
    expect(await storedWinners()).toEqual(["neg"]);
  });
});
