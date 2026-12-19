/**
 * @fileoverview `GET /api/rounds?usingFlow=<id>` against a real in-memory
 * SQLite database: only the caller's saved rounds whose `flowIds` include
 * the flow, newest first, skipping rows whose `data` can't be parsed and
 * matching only integer ids, all in SQL (the route never selects `data`). The
 * plain list is unchanged.
 */

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { savedRounds, user } from "@/lib/database/schema";
import { applySchema } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
const session = vi.hoisted(() => ({ userId: null as string | null }));

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  getCloudflareContext: () => undefined,
}));
vi.mock("@/lib/auth/session", () => ({
  getUserId: async () => session.userId,
  getUserIdOrUnavailable: async () => session.userId,
}));

const roundsList = await import("@/app/api/rounds/route");

function get(query = "") {
  return roundsList.GET(new NextRequest(`https://debate-ai.com/api/rounds${query}`));
}

async function addRound(userId: string, clientId: number, data: string | number[], minute: number) {
  const json = typeof data === "string" ? data : JSON.stringify({ id: clientId, flowIds: data });
  const at = new Date(Date.UTC(2026, 0, 1, 0, minute));
  await db.insert(savedRounds).values({ userId, clientId, label: `R${clientId}`, data: json, createdAt: at, updatedAt: at });
}

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  db = drizzle(client, { schema });
  const now = new Date("2026-01-01T00:00:00Z");
  await db.insert(user).values([
    { id: "u1", name: "One", email: "u1@example.com", createdAt: now, updatedAt: now },
    { id: "u2", name: "Two", email: "u2@example.com", createdAt: now, updatedAt: now },
  ]);
  session.userId = "u1";
});

describe("GET /api/rounds?usingFlow=", () => {
  it("lists only the caller's rounds that use the flow, newest first", async () => {
    await addRound("u1", 10, [1, 2], 1);
    await addRound("u1", 11, [3], 2);
    await addRound("u1", 12, [2], 3);
    await addRound("u2", 13, [2], 4);
    const res = await get("?usingFlow=2");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { clientId: number; label: string; updatedAt: string }[];
    expect(body.map((r) => r.clientId)).toEqual([12, 10]);
    expect(body[0]).toEqual({ clientId: 12, label: "R12", updatedAt: "2026-01-01T00:03:00.000Z" });
  });

  it("skips a round whose data can't be parsed, and answers [] when none match", async () => {
    await addRound("u1", 10, "{not json", 1);
    await addRound("u1", 11, [5], 2);
    expect(await (await get("?usingFlow=5")).json()).toEqual([
      { clientId: 11, label: "R11", updatedAt: "2026-01-01T00:02:00.000Z" },
    ]);
    expect(await (await get("?usingFlow=99")).json()).toEqual([]);
  });

  it("matches only integer ids in a flowIds array, as readSavedRoundFlowIds reads them", async () => {
    await addRound("u1", 10, JSON.stringify({ id: 10, flowIds: ["7", 7.5, true, null] }), 1);
    await addRound("u1", 11, JSON.stringify({ id: 11, flowIds: { a: 7 } }), 2);
    await addRound("u1", 12, JSON.stringify({ id: 12 }), 3);
    await addRound("u1", 13, JSON.stringify([7]), 4);
    await addRound("u1", 14, JSON.stringify({ id: 14, flowIds: [7, 7, 8] }), 5);
    await addRound("u1", 15, "", 6);
    await addRound("u1", 16, JSON.stringify({ id: 16, flowIds: [-7, 70, 0] }), 7);
    // A repeated id still lists the round once.
    expect(((await (await get("?usingFlow=7")).json()) as { clientId: number }[]).map((r) => r.clientId)).toEqual([
      14,
    ]);
    expect(((await (await get("?usingFlow=-7")).json()) as { clientId: number }[]).map((r) => r.clientId)).toEqual([
      16,
    ]);
    expect(((await (await get("?usingFlow=0")).json()) as { clientId: number }[]).map((r) => r.clientId)).toEqual([
      16,
    ]);
  });

  it("matches in SQL without reading any round's data", async () => {
    await addRound("u1", 10, [3], 1);
    const select = vi.spyOn(db, "select");
    await get("?usingFlow=3");
    expect(select).toHaveBeenCalledTimes(1);
    expect(Object.keys(select.mock.calls[0][0] ?? {}).sort()).toEqual(["clientId", "label", "updatedAt"]);
    select.mockRestore();
  });

  it("rejects a non-integer flow id with 400 and answers 401 when signed out", async () => {
    for (const bad of ["abc", "1.5", ""]) {
      expect((await get(`?usingFlow=${bad}`)).status).toBe(400);
    }
    session.userId = null;
    expect((await get("?usingFlow=2")).status).toBe(401);
  });

  it("leaves the plain list unchanged", async () => {
    await addRound("u1", 10, [1], 1);
    await addRound("u1", 11, "{not json", 2);
    const body = (await (await get()).json()) as { clientId: number }[];
    expect(body.map((r) => r.clientId)).toEqual([11, 10]);
  });
});
