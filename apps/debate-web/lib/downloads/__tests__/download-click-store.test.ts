/**
 * @fileoverview Unique-IP download click store + API route against an
 * in-memory SQLite database: one row per (ip, target), salted hashes, and
 * per-target counters for the Features panel.
 */

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";

const db = drizzle(createClient({ url: ":memory:" }), { schema });

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  getVisitorRequestMeta: () => undefined,
}));

const route = await import("@/app/api/downloads/click/route");
const {
  ensureDownloadClickTable,
  hashDownloadClickAddress,
  loadDownloadClickCounts,
  resetEnsuredDownloadClickTable,
} = await import("@/lib/downloads/download-click-store");

const postClick = (body: unknown, ip = "203.0.113.1") => {
  const request = new Request("https://debate-ai.com/api/downloads/click", {
    method: "POST",
    headers: {
      "cf-connecting-ip": ip,
      "user-agent": "vitest",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return route.POST(request);
};

describe("app download click analytics", () => {
  beforeEach(async () => {
    resetEnsuredDownloadClickTable();
    await ensureDownloadClickTable(db as never);
    await db.run(sql`DELETE FROM app_download_clicks`);
  });

  it("stores a salted IP hash, never the raw address", async () => {
    const res = await postClick({ target: "windows" }, "203.0.113.9");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: true,
      inserted: true,
      counts: { windows: 1 },
      total: 1,
    });

    const rows = (await db.all(
      sql`SELECT ip_hash, download_target FROM app_download_clicks`,
    )) as { ip_hash: string; download_target: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0].download_target).toBe("windows");
    expect(rows[0].ip_hash).toBe(await hashDownloadClickAddress("203.0.113.9"));
    expect(rows[0].ip_hash).not.toContain("203.0.113");
  });

  it("does not count the same IP twice for the same download target", async () => {
    expect((await postClick({ target: "ios" }, "198.51.100.1")).status).toBe(200);
    const second = await postClick({ target: "ios" }, "198.51.100.1");
    expect(await second.json()).toMatchObject({
      ok: true,
      inserted: false,
      counts: { ios: 1 },
      total: 1,
    });

    const totals = await loadDownloadClickCounts(db as never);
    expect(totals).toEqual({
      counts: expect.objectContaining({ ios: 1, windows: 0 }),
      total: 1,
    });
  });

  it("counts the same IP once per distinct download target", async () => {
    await postClick({ target: "chrome-extension" }, "198.51.100.2");
    await postClick({ target: "android" }, "198.51.100.2");
    const res = await postClick({ target: "android" }, "198.51.100.2");
    expect(await res.json()).toMatchObject({
      inserted: false,
      counts: { "chrome-extension": 1, android: 1 },
      total: 2,
    });
  });

  it("rejects unknown download targets", async () => {
    const res = await postClick({ target: "file-market" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid download target" });
  });

  it("GET returns the current per-target counters", async () => {
    await postClick({ target: "macos" }, "203.0.113.10");
    await postClick({ target: "linux" }, "203.0.113.11");
    const res = await route.GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: true,
      counts: { macos: 1, linux: 1 },
      total: 2,
    });
  });

  it("skips inserts when no client IP is available", async () => {
    const request = new Request("https://debate-ai.com/api/downloads/click", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ target: "windows" }),
    });
    const res = await route.POST(request);
    expect(await res.json()).toMatchObject({
      ok: true,
      inserted: false,
      skipped: "no-ip",
      total: 0,
    });
  });
});
