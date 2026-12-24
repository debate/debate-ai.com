/**
 * @fileoverview `GET /api/judge-pool/openings` — host-only paired judges for a
 * tournament's openings.
 */

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

let signedInAs: string | null = "host";
let sessionEmail: string | null = "host@example.com";
let allowed = true;
let lookupFails = false;

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => ({}) }));
vi.mock("@/lib/auth/session", () => {
  class SessionUnavailableError extends Error {
    constructor() {
      super("Could not look up the session; try again shortly.");
      this.name = "SessionUnavailableError";
    }
  }
  return {
    getUserIdOrUnavailable: async () => {
      if (lookupFails) throw new SessionUnavailableError();
      return signedInAs;
    },
    getSessionOrUnavailable: async () => {
      if (lookupFails) throw new SessionUnavailableError();
      return sessionEmail ? { user: { email: sessionEmail } } : null;
    },
  };
});
vi.mock("@/lib/judge-pool/openings", () => ({
  canSeeTournamentPairings: async () => allowed,
  pairHostedOpenings: async () => [
    {
      eventId: 1,
      eventAbbr: "LD",
      eventName: "Lincoln Douglas",
      judgesNeeded: 2,
      remaining: 1,
      judges: [{ id: "judge", name: "Casey Judge", imageUrl: null }],
    },
  ],
}));

const { GET } = await import("@/app/api/judge-pool/openings/route");

const get = (query: string) => GET(new NextRequest(`https://debate-ai.com/api/judge-pool/openings${query}`));

describe("GET /api/judge-pool/openings", () => {
  beforeEach(() => {
    signedInAs = "host";
    sessionEmail = "host@example.com";
    allowed = true;
    lookupFails = false;
  });

  it("is account-only", async () => {
    signedInAs = null;
    expect((await get("?tournId=7")).status).toBe(401);
  });

  it("asks for a tournament id", async () => {
    expect((await get("")).status).toBe(400);
  });

  it("refuses a signed-in user who does not host the tournament", async () => {
    allowed = false;
    expect((await get("?tournId=7")).status).toBe(403);
  });

  it("returns the paired judges for the host", async () => {
    const res = await get("?tournId=7");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      openings: [
        {
          eventId: 1,
          eventAbbr: "LD",
          eventName: "Lincoln Douglas",
          judgesNeeded: 2,
          remaining: 1,
          judges: [{ id: "judge", name: "Casey Judge", imageUrl: null }],
        },
      ],
    });
  });

  it("answers 503 when the session lookup fails", async () => {
    lookupFails = true;
    expect((await get("?tournId=7")).status).toBe(503);
  });
});
