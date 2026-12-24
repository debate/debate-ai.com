/**
 * @fileoverview Guest video watch store + beacon/admin routes against an
 * in-memory SQLite database: distinct (ip, video) rows, salted IP hashes,
 * watch-time accumulation, a per-IP ranking helper, and an admin daily series.
 */

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";

const db = drizzle(createClient({ url: ":memory:" }), { schema });
let signedInAs: string | null = null;
let isAdmin = false;
let visitorMeta:
  | {
      ip: string | null;
      location: {
        city: string | null;
        region: string | null;
        country: string | null;
        latitude: number | null;
        longitude: number | null;
        timezone: string | null;
      };
    }
  | undefined;

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  getVisitorRequestMeta: () => visitorMeta,
}));
vi.mock("@/lib/auth/session", () => ({ getUserId: async () => signedInAs }));
vi.mock("@/lib/auth/admin", () => ({ getAdminAccess: async () => ({ isAdmin, email: null }) }));

const beacon = await import("@/app/api/videos/watch-beacon/route");
const admin = await import("@/app/api/admin/videos/guest-watches/route");
const {
  ensureGuestWatchTable,
  hashGuestWatchAddress,
  loadGuestWatchTotals,
  loadGuestWatchesPerDay,
  loadTopGuestsByIp,
  recordGuestVideoWatch,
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
  visitorMeta = {
    ip,
    location: {
      city: location.city ?? null,
      region: location.region ?? null,
      country: location.country ?? null,
      latitude: null,
      longitude: null,
      timezone: null,
    },
  };
  const request = new Request("https://debate-ai.com/api/videos/watch-beacon", {
    method: "POST",
    headers: {
      "cf-connecting-ip": ip,
      "user-agent": "vitest",
      "content-type": "application/json",
      ...(location.city ? { "x-debate-visitor-city": location.city } : {}),
      ...(location.region ? { "x-debate-visitor-region": location.region } : {}),
      ...(location.country ? { "x-debate-visitor-country": location.country } : {}),
    },
    body: JSON.stringify(body),
  });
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
    visitorMeta = undefined;
    resetEnsuredGuestWatchTable();
    await ensureGuestWatchTable(db as never);
    await db.run(sql`DELETE FROM guest_video_watches`);
  });

  it("hashes IPv4-mapped and plain IPv4 to the same guest identity", async () => {
    expect(
      (await postBeacon({ videoId: YT }, "::ffff:203.0.113.77", { city: "Boston", country: "US" }))
        .status,
    ).toBe(200);
    expect((await postBeacon({ videoId: YT }, "203.0.113.77")).status).toBe(200); // same guest, same video
    expect((await postBeacon({ videoId: YT2 }, "203.0.113.77")).status).toBe(200);

    const totals = await loadGuestWatchTotals(db as never);
    expect(totals).toEqual({
      totalWatches: 2,
      uniqueGuests: 1,
      uniqueVideos: 2,
      totalWatchSeconds: 0,
    });
    const rows = (await db.all(sql`SELECT DISTINCT ip_hash FROM guest_video_watches`)) as {
      ip_hash: string;
    }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.ip_hash).toBe(await hashGuestWatchAddress("203.0.113.77"));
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
      sql`SELECT ip_hash, video_id, city, region, country, watched_seconds FROM guest_video_watches`,
    )) as {
      ip_hash: string;
      video_id: string;
      city: string | null;
      region: string | null;
      country: string | null;
      watched_seconds: number;
    }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.video_id).toBe(YT);
    expect(rows[0]!.ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.ip_hash).not.toContain("203.0.113.1");
    expect(rows[0]!.ip_hash).toBe(await hashGuestWatchAddress("203.0.113.1"));
    expect(rows[0]).toMatchObject({
      city: "Austin",
      region: "Texas",
      country: "US",
      watched_seconds: 0,
    });
  });

  it("counts a video once per guest IP, accumulates hours, and ranks with latest cities", async () => {
    expect(
      (await postBeacon({ videoId: YT }, "198.51.100.1", { city: "Denver", country: "US" })).status,
    ).toBe(200);
    expect((await postBeacon({ videoId: YT }, "198.51.100.1")).status).toBe(200); // duplicate open
    expect(
      (
        await postBeacon(
          { videoId: YT, watchedSeconds: 30 },
          "198.51.100.1",
          { city: "Denver", country: "US" },
        )
      ).status,
    ).toBe(200);
    expect((await postBeacon({ videoId: YT2 }, "198.51.100.1")).status).toBe(200);
    expect(
      (await postBeacon({ videoId: YT }, "198.51.100.2", { city: "London", country: "GB" })).status,
    ).toBe(200);
    expect((await postBeacon({ videoId: YT2 }, "198.51.100.2")).status).toBe(200);
    expect(
      (
        await postBeacon(
          { videoId: YT3, watchedSeconds: 45 },
          "198.51.100.2",
          { city: "London", country: "GB" },
        )
      ).status,
    ).toBe(200);

    const totals = await loadGuestWatchTotals(db as never);
    expect(totals).toEqual({
      totalWatches: 5,
      uniqueGuests: 2,
      uniqueVideos: 3,
      totalWatchSeconds: 75,
    });

    const top = await loadTopGuestsByIp(db as never, 10);
    expect(top).toHaveLength(2);
    expect(top[0]).toMatchObject({
      watches: 3,
      watchedSeconds: 45,
      city: "London",
      country: "GB",
    });
    expect(top[1]).toMatchObject({
      watches: 2,
      watchedSeconds: 30,
      city: "Denver",
      country: "US",
    });
  });

  it("prefers the latest city over lexicographic MAX (NYC colo bug)", async () => {
    await postBeacon({ videoId: YT }, "198.51.100.9", {
      city: "New York City",
      region: "New York",
      country: "US",
    });
    await postBeacon(
      { videoId: YT2, watchedSeconds: 12 },
      "198.51.100.9",
      { city: "Austin", region: "Texas", country: "US" },
    );

    const top = await loadTopGuestsByIp(db as never, 5);
    expect(top[0]).toMatchObject({ city: "Austin", region: "Texas", watches: 2 });
  });

  it("rejects an invalid video id and skips signed-in callers", async () => {
    expect((await postBeacon({ videoId: "short" })).status).toBe(400);
    visitorMeta = {
      ip: null,
      location: {
        city: null,
        region: null,
        country: null,
        latitude: null,
        longitude: null,
        timezone: null,
      },
    };
    expect(
      (
        await beacon.POST(
          new Request("https://debate-ai.com/api/videos/watch-beacon", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ videoId: YT }),
          }),
        )
      ).status,
    ).toBe(200); // no IP → skip
    signedInAs = "user-1";
    const signedIn = await postBeacon({ videoId: YT });
    expect(signedIn.status).toBe(200);
    expect(await signedIn.json()).toMatchObject({ skipped: "signed-in" });
    expect(await loadGuestWatchTotals(db as never)).toEqual({
      totalWatches: 0,
      uniqueGuests: 0,
      uniqueVideos: 0,
      totalWatchSeconds: 0,
    });
  });

  it("does not hash a Cloudflare edge hop without a Worker visitor snapshot", async () => {
    visitorMeta = undefined;
    const res = await beacon.POST(
      new Request("https://debate-ai.com/api/videos/watch-beacon", {
        method: "POST",
        headers: {
          // No ALS — only an edge address as CF-Connecting-IP (the NYC bug input).
          "cf-connecting-ip": "104.16.1.1",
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
      totalWatchSeconds: 0,
    });
  });

  it("keeps a WARP/CF IP hash from ALS but omits misleading colo city", async () => {
    visitorMeta = {
      ip: "104.16.1.1",
      location: {
        city: "New York City",
        region: "New York",
        country: "US",
        latitude: null,
        longitude: null,
        timezone: null,
      },
    };
    const res = await beacon.POST(
      new Request("https://debate-ai.com/api/videos/watch-beacon", {
        method: "POST",
        headers: {
          "cf-connecting-ip": "104.16.1.1",
          "content-type": "application/json",
        },
        body: JSON.stringify({ videoId: YT }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, inserted: true });
    const rows = (await db.all(
      sql`SELECT city, region, country, ip_hash FROM guest_video_watches`,
    )) as { city: string | null; region: string | null; country: string | null; ip_hash: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.ip_hash).toBe(await hashGuestWatchAddress("104.16.1.1"));
    expect(rows[0]).toMatchObject({ city: null, region: null, country: null });
  });

  it("groups distinct opens into a continuous UTC daily series", async () => {
    const dayA = Date.UTC(2026, 2, 15, 12) / 1000;
    const dayB = Date.UTC(2026, 2, 17, 8) / 1000;
    const ip = await hashGuestWatchAddress("203.0.113.9");
    expect(ip).toBeTruthy();
    await recordGuestVideoWatch(db as never, ip!, YT, undefined, dayA);
    await recordGuestVideoWatch(db as never, ip!, YT2, undefined, dayA);
    await recordGuestVideoWatch(db as never, ip!, YT3, undefined, dayB);

    const series = await loadGuestWatchesPerDay(db as never, 5, dayB);
    expect(series).toEqual([
      { label: "2026-03-13", watches: 0 },
      { label: "2026-03-14", watches: 0 },
      { label: "2026-03-15", watches: 2 },
      { label: "2026-03-16", watches: 0 },
      { label: "2026-03-17", watches: 1 },
    ]);
  });

  it("serves totals and the daily series only to admins", async () => {
    await postBeacon({ videoId: YT }, "203.0.113.50");
    expect((await admin.GET(new Request("https://debate-ai.com/api/admin/videos/guest-watches"))).status).toBe(
      403,
    );

    isAdmin = true;
    await postBeacon(
      { videoId: YT2, watchedSeconds: 20 },
      "203.0.113.50",
      { city: "Seattle", region: "Washington", country: "US" },
    );
    const res = await admin.GET(
      new Request("https://debate-ai.com/api/admin/videos/guest-watches?days=7"),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.totals.totalWatches).toBe(2);
    expect(body.totals.totalWatchSeconds).toBe(20);
    expect(body.days).toBe(7);
    expect(body.daily).toHaveLength(7);
    expect(body.daily.every((point: { label: string; watches: number }) => typeof point.label === "string")).toBe(
      true,
    );
    expect(body.daily.reduce((sum: number, point: { watches: number }) => sum + point.watches, 0)).toBe(2);
    expect(body.topGuests).toBeUndefined();
  });

  it("does not ALTER guest_video_watches when the table already exists", async () => {
    const statements: string[] = [];
    const originalAll = db.all.bind(db);
    const originalRun = db.run.bind(db);
    const sqlText = (query: unknown) => {
      if (typeof query === "string") return query;
      if (query && typeof query === "object") {
        const sqlQuery = query as { sql?: unknown; queryChunks?: Array<{ value?: unknown }> };
        if (typeof sqlQuery.sql === "string") return sqlQuery.sql;
        if (Array.isArray(sqlQuery.queryChunks)) {
          return sqlQuery.queryChunks.map((chunk) => (Array.isArray(chunk?.value) ? chunk.value.join("") : "")).join("");
        }
      }
      return String(query);
    };
    db.all = ((query: unknown) => {
      statements.push(sqlText(query));
      return originalAll(query as never);
    }) as typeof db.all;
    db.run = ((query: unknown) => {
      statements.push(sqlText(query));
      return originalRun(query as never);
    }) as typeof db.run;
    resetEnsuredGuestWatchTable();
    await ensureGuestWatchTable(db as never);
    db.all = originalAll as typeof db.all;
    db.run = originalRun as typeof db.run;
    expect(statements.some((text) => /ALTER TABLE/i.test(text))).toBe(false);
    expect(statements.some((text) => /sqlite_master/i.test(text))).toBe(true);
  });
});
