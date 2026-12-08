/**
 * @fileoverview Guest video watch store + beacon/admin routes against an
 * in-memory SQLite database: distinct (ip, video) rows, salted IP hashes, and
 * an admin-only leaderboard.
 */

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "@/lib/database/schema";

const db = drizzle(createClient({ url: ":memory:" }), { schema });
let signedInAs: string | null = null;
let isAdmin = false;

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  // Tests stamp geo on the Request; ALS is unset outside the Worker.
  getVisitorRequestMeta: () => undefined,
}));
vi.mock("@/lib/auth/session", () => ({ getUserId: async () => signedInAs }));
vi.mock("@/lib/auth/admin", () => ({ getAdminAccess: async () => ({ isAdmin, email: null }) }));

const beacon = await import("@/app/api/videos/watch-beacon/route");
const admin = await import("@/app/api/admin/videos/guest-watches/route");
const {
  ensureGuestWatchTable,
  hashGuestWatchAddress,
  loadGuestWatchTotals,
  loadTopGuestsByIp,
  resetEnsuredGuestWatchTable,
} = await import("@/lib/videos/guest-watch-store");

const YT = "dQw4w9WgXcQ";
const YT2 = "jNQXAC9IVRw";
const YT3 = "9bZkp7q19f0";

const postBeacon = (
  body: unknown,
  ip = "203.0.113.1",
  location: { city?: string; region?: string; country?: string } = {},
) => {
  const request = new Request("https://debate-ai.com/api/videos/watch-beacon", {
    method: "POST",
    headers: {
      "cf-connecting-ip": ip,
      "user-agent": "vitest",
      "content-type": "application/json",
      // Worker-stamped trusted headers (what production stamps from request.cf).
      ...(location.city ? { "x-debate-visitor-city": location.city } : {}),
      ...(location.region ? { "x-debate-visitor-region": location.region } : {}),
      ...(location.country ? { "x-debate-visitor-country": location.country } : {}),
    },
    body: JSON.stringify(body),
  });
  // Edge attestation so cf-* fallbacks remain available in other paths.
  if (location.city || location.country) {
    Object.defineProperty(request, "cf", {
      value: {
        colo: "DFW",
        city: location.city,
        region: location.region,
        country: location.country,
      },
      enumerable: true,
      configurable: true,
    });
  }
  return beacon.POST(request);
};

describe("guest video watch analytics", () => {
  beforeEach(async () => {
    signedInAs = null;
    isAdmin = false;
    resetEnsuredGuestWatchTable();
    await ensureGuestWatchTable(db as never);
    await db.run(sql`DELETE FROM guest_video_watches`);
  });

  it("stores a salted IP hash and Cloudflare city, never the raw address", async () => {
    const res = await postBeacon(
      { videoId: YT },
      "203.0.113.1",
      { city: "Austin", region: "Texas", country: "US" },
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, inserted: true });

    const rows = (await db.all(
      sql`SELECT ip_hash, video_id, city, region, country FROM guest_video_watches`,
    )) as {
      ip_hash: string;
      video_id: string;
      city: string | null;
      region: string | null;
      country: string | null;
    }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.video_id).toBe(YT);
    expect(rows[0]!.ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.ip_hash).not.toContain("203.0.113.1");
    expect(rows[0]!.ip_hash).toBe(await hashGuestWatchAddress("203.0.113.1"));
    expect(rows[0]).toMatchObject({ city: "Austin", region: "Texas", country: "US" });
  });

  it("counts a video once per guest IP and ranks top guests with cities", async () => {
    expect(
      (await postBeacon({ videoId: YT }, "198.51.100.1", { city: "Denver", country: "US" })).status,
    ).toBe(200);
    expect((await postBeacon({ videoId: YT }, "198.51.100.1")).status).toBe(200); // duplicate
    expect((await postBeacon({ videoId: YT2 }, "198.51.100.1")).status).toBe(200);
    expect(
      (await postBeacon({ videoId: YT }, "198.51.100.2", { city: "London", country: "GB" })).status,
    ).toBe(200);
    expect((await postBeacon({ videoId: YT2 }, "198.51.100.2")).status).toBe(200);
    expect((await postBeacon({ videoId: YT3 }, "198.51.100.2")).status).toBe(200);

    const totals = await loadGuestWatchTotals(db as never);
    expect(totals).toEqual({ totalWatches: 5, uniqueGuests: 2, uniqueVideos: 3 });

    const top = await loadTopGuestsByIp(db as never, 10);
    expect(top).toHaveLength(2);
    expect(top[0]).toMatchObject({ watches: 3, city: "London", country: "GB" });
    expect(top[1]).toMatchObject({ watches: 2, city: "Denver", country: "US" });
  });

  it("rejects an invalid video id and skips signed-in callers", async () => {
    expect((await postBeacon({ videoId: "short" })).status).toBe(400);
    expect((await postBeacon({ videoId: YT }, "")).status).toBe(200); // no IP → skip
    signedInAs = "user-1";
    const signedIn = await postBeacon({ videoId: YT });
    expect(signedIn.status).toBe(200);
    expect(await signedIn.json()).toMatchObject({ skipped: "signed-in" });
    expect(await loadGuestWatchTotals(db as never)).toEqual({
      totalWatches: 0,
      uniqueGuests: 0,
      uniqueVideos: 0,
    });
  });

  it("does not hash a Cloudflare edge hop from X-Forwarded-For as a guest", async () => {
    const res = await beacon.POST(
      new Request("https://debate-ai.com/api/videos/watch-beacon", {
        method: "POST",
        headers: {
          // No CF-Connecting-IP — only an edge address in XFF (the NYC bug input).
          "x-forwarded-for": "104.16.1.1",
          "content-type": "application/json",
          "x-debate-visitor-city": "New York City",
          "x-debate-visitor-region": "New York",
        },
        body: JSON.stringify({ videoId: YT }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, skipped: "no-ip" });
    expect(await loadGuestWatchTotals(db as never)).toEqual({
      totalWatches: 0,
      uniqueGuests: 0,
      uniqueVideos: 0,
    });
  });

  it("serves totals and the leaderboard only to admins", async () => {
    await postBeacon({ videoId: YT }, "203.0.113.50");
    expect((await admin.GET(new Request("https://debate-ai.com/api/admin/videos/guest-watches"))).status).toBe(
      403,
    );

    isAdmin = true;
    await postBeacon(
      { videoId: YT2 },
      "203.0.113.50",
      { city: "Seattle", region: "Washington", country: "US" },
    );
    const res = await admin.GET(new Request("https://debate-ai.com/api/admin/videos/guest-watches"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.totals.totalWatches).toBe(2);
    expect(body.topGuests).toHaveLength(1);
    expect(body.topGuests[0].watches).toBe(2);
    expect(body.topGuests[0].ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(body.topGuests[0]).toMatchObject({
      city: "Seattle",
      region: "Washington",
      country: "US",
    });
  });
});
