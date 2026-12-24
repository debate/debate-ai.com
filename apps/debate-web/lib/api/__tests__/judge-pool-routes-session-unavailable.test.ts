/**
 * @fileoverview Every verb of `/api/judge-pool` (the pool `GET`, `/listing`
 * `PUT`, `/hires` `POST` and `/hires/[hireId]` `PATCH`) answers `503 busy`
 * (with `Retry-After`), not 401, when the session lookup itself fails — and
 * saves no listing, sends or moves no hire request and notifies nobody. A
 * real sign-out still answers 401.
 */

import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
const session: { userId: string | null; lookupFails: boolean } = { userId: "organizer", lookupFails: false };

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
    getSessionOrUnavailable: async () => {
      if (session.lookupFails) throw new SessionUnavailableError();
      return session.userId ? { user: { email: `${session.userId}@example.com` } } : null;
    },
  };
});

const pool = await import("@/app/api/judge-pool/route");
const listingRoute = await import("@/app/api/judge-pool/listing/route");
const hires = await import("@/app/api/judge-pool/hires/route");
const hireById = await import("@/app/api/judge-pool/hires/[hireId]/route");
const openings = await import("@/app/api/judge-pool/openings/route");

const HIRE_ID = "22222222-2222-4222-8222-222222222222";
const LISTING = {
  active: true,
  weekends: ["2026-10-17", "2026-11-21"],
  states: ["CA"],
  canTravel: true,
  formats: ["ld"],
  philosophy: "Tech over truth.",
};
const request = (path: string, method: string, body?: unknown) =>
  new NextRequest(`https://debate-ai.com/api/judge-pool${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const calls: Array<[string, () => Promise<Response>]> = [
  ["GET judge-pool", () => pool.GET()],
  ["GET judge-pool/openings", () => openings.GET(request("/openings?tournId=7", "GET"))],
  ["PUT judge-pool/listing", () => listingRoute.PUT(request("/listing", "PUT", LISTING))],
  [
    "POST judge-pool/hires",
    () =>
      hires.POST(
        request("/hires", "POST", {
          judgeId: "judge",
          tournamentName: "Bay Area Invitational",
          weekend: "2026-11-21",
          offer: "$300",
          message: "",
        }),
      ),
  ],
  [
    "PATCH judge-pool/hires/[hireId]",
    () =>
      hireById.PATCH(request(`/hires/${HIRE_ID}`, "PATCH", { action: "cancel" }), {
        params: Promise.resolve({ hireId: HIRE_ID }),
      }),
  ],
];

describe("judge pool when the session lookup fails", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-12T12:00:00Z"));
    session.userId = "organizer";
    session.lookupFails = false;
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db
      .insert(schema.user)
      .values(
        ["judge", "organizer"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })),
      );
    await db.insert(schema.judgePoolListings).values({
      userId: "judge",
      active: true,
      weekends: JSON.stringify(LISTING.weekends),
      states: JSON.stringify(LISTING.states),
      canTravel: true,
      formats: JSON.stringify(LISTING.formats),
      philosophy: LISTING.philosophy,
      updatedAt: now,
    });
    await db.insert(schema.judgeHireRequests).values({
      id: HIRE_ID,
      organizerId: "organizer",
      judgeId: "judge",
      tournamentName: "Fall Classic",
      weekend: "2026-10-17",
      offer: "",
      message: "",
      status: "pending",
      createdAt: now,
      updatedAt: now,
    });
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

  it("serves the pool to a signed-in viewer", async () => {
    const res = await pool.GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.viewer.id).toBe("organizer");
    expect(body.pool.map((entry: { judge: { id: string } }) => entry.judge.id)).toEqual(["judge"]);
    expect(body.hires.map((hire: { id: string }) => hire.id)).toEqual([HIRE_ID]);
  });

  it("saves, sends, moves and notifies nothing while the lookup fails", async () => {
    session.lookupFails = true;
    for (const [, call] of calls) expect((await call()).status).toBe(503);
    const listings = await db.select().from(schema.judgePoolListings);
    expect(listings.map((row) => row.userId)).toEqual(["judge"]);
    const rows = await db.select().from(schema.judgeHireRequests);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: HIRE_ID, status: "pending" });
    expect(await db.select().from(schema.notifications)).toEqual([]);
  });
});
