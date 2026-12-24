/**
 * @fileoverview `/api/flows/[clientId]` and `/api/rounds/[clientId]` against a
 * real SQLite database: a saved flow or round is private to its account, saves
 * go through optimistic-concurrency checks, a damaged row is reported
 * rather than served, and a failed session lookup answers 503 (retry) rather
 * than 401 (signed out). The list routes `/api/flows` and `/api/rounds` are
 * covered at the bottom.
 */

import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = "alex";
/** When set, the session lookup itself fails (D1 overloaded), as `getUserIdOrUnavailable` reports it. */
let lookupFails = false;

/** Matched by name in `isTransientRouteError`, like the real `SessionUnavailableError`. */
class SessionUnavailableError extends Error {
  override name = "SessionUnavailableError";
}

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({
  getUserIdOrUnavailable: async () => {
    if (lookupFails) throw new SessionUnavailableError("Failed to get session");
    return signedInAs;
  },
}));

const flows = await import("@/app/api/flows/[clientId]/route");
const rounds = await import("@/app/api/rounds/[clientId]/route");
const flowList = await import("@/app/api/flows/route");
const roundList = await import("@/app/api/rounds/route");

type Handler = (req: NextRequest, ctx: { params: Promise<{ clientId: string }> }) => Promise<Response>;
const send = (handler: unknown, id: string | number, method: string, body?: unknown) =>
  (handler as Handler)(
    new NextRequest(`https://debate-ai.com/api/x/${id}`, {
      method,
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ clientId: String(id) }) },
  );

beforeEach(async () => {
  signedInAs = "alex";
  lookupFails = false;
  db = drizzle(await freshSchemaClient(), { schema });
  const now = new Date();
  await db.insert(schema.user).values(["alex", "sam"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
});

const flow = (id: number, content = "Contention 1") => ({
  id, content, level: 0, columns: ["1AC"], invert: false, focus: false, index: 0, lastFocus: [], children: [],
});
const round = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  tournamentName: "Nationals",
  roundLevel: "Finals",
  debaters: { aff: ["A", "B"], neg: ["C", "D"] },
  judges: ["J"],
  flowIds: [],
  timestamp: 1,
  status: "completed",
  ...extra,
});

describe.each([
  {
    name: "/api/flows/[clientId]",
    handlers: flows,
    field: "flow",
    table: schema.savedFlows,
    make: (id: number, content?: string) => flow(id, content),
    label: (content: string) => content,
    invalid: { id: 1, content: 5 },
    huge: () => flow(1, "x".repeat(2_000_001)),
    damaged: "damaged flow",
  },
  {
    name: "/api/rounds/[clientId]",
    handlers: rounds,
    field: "round",
    table: schema.savedRounds,
    make: (id: number, title?: string) => round(id, title ? { title } : {}),
    label: (title: string) => title,
    invalid: { id: 1 },
    huge: () => round(1, { title: "x".repeat(2_000_001) }),
    damaged: "damaged round",
  },
])("$name", ({ handlers, field, table, make, invalid, huge, damaged }) => {
  const put = (id: number | string, body: unknown) => send(handlers.PUT, id, "PUT", body);
  const get = (id: number | string) => send(handlers.GET, id, "GET");
  const rowOf = async (userId: string, clientId: number) =>
    (await db.select().from(table).where(and(eq(table.userId, userId), eq(table.clientId, clientId))))[0];

  it("rejects non-integer ids before anything else", async () => {
    signedInAs = null;
    for (const method of ["GET", "PUT", "DELETE"] as const) {
      expect((await send(handlers[method], "abc", method)).status).toBe(400);
      expect((await send(handlers[method], "1.5", method)).status).toBe(400);
    }
  });

  it("requires a session for every verb", async () => {
    signedInAs = null;
    expect((await get(1)).status).toBe(401);
    expect((await put(1, { [field]: make(1) })).status).toBe(401);
    expect((await send(handlers.DELETE, 1, "DELETE")).status).toBe(401);
  });

  it("answers 503 busy, not 401, for every verb when the session lookup fails, and writes nothing", async () => {
    await put(1, { [field]: make(1, "Kept") });
    const before = await rowOf("alex", 1);
    lookupFails = true;
    vi.spyOn(console, "warn").mockImplementation(() => {});

    for (const res of [
      await get(1),
      await put(1, { [field]: make(1, "Lost"), force: true }),
      await put(2, { [field]: make(2) }),
      await send(handlers.DELETE, 1, "DELETE"),
    ]) {
      expect(res.status).toBe(503);
      expect(res.headers.get("Retry-After")).toBe("5");
      expect(await res.json()).toMatchObject({ busy: true });
    }

    expect(await rowOf("alex", 1)).toEqual(before);
    expect(await rowOf("alex", 2)).toBeUndefined();
  });

  it("validates the body, the id and the size of a save", async () => {
    expect((await put(1, "{nope")).status).toBe(400);
    expect((await put(1, null)).status).toBe(400);
    expect((await put(1, { [field]: invalid })).status).toBe(400);
    const mismatch = await put(2, { [field]: make(1) });
    expect(mismatch.status).toBe(400);
    expect((await mismatch.json()).error).toContain("must match the URL");
    expect((await put(1, { [field]: huge() })).status).toBe(413);
  });

  it("saves a new record, loads it back and keeps accounts apart", async () => {
    const saved = await (await put(1, { [field]: make(1, "Opening") })).json();
    expect(saved).toMatchObject({ clientId: 1, label: expect.stringContaining("Opening") });

    expect(await (await get(1)).json()).toMatchObject({ id: 1 });
    signedInAs = "sam";
    expect((await get(1)).status).toBe(404);
  });

  it("derives a fallback label when the record has no title", async () => {
    const { label } = await (await put(1, { [field]: make(1) })).json();
    expect(label.length).toBeGreaterThan(0);
  });

  it("refuses to overwrite a version the caller has not seen, unless forced", async () => {
    await put(1, { [field]: make(1, "v1") });

    const blind = await put(1, { [field]: make(1, "v2") });
    expect(blind.status).toBe(409);
    expect(await blind.json()).toMatchObject({ current: { clientId: 1 } });

    const stale = await put(1, { [field]: make(1, "v2"), baseUpdatedAt: "2000-01-01T00:00:00.000Z" });
    expect(stale.status).toBe(409);

    const base = (await rowOf("alex", 1)).updatedAt.toISOString();
    expect((await put(1, { [field]: make(1, "v2"), baseUpdatedAt: base })).status).toBe(200);
    expect(JSON.parse((await rowOf("alex", 1)).data)).toMatchObject({ id: 1 });

    expect((await put(1, { [field]: make(1, "v3"), force: true })).status).toBe(200);
    expect(await db.select().from(table)).toHaveLength(1);
  });

  it("accepts the version a save answered with as the base of the next save", async () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T00:00:00.823Z"), toFake: ["Date"] });
    try {
      const first = await (await put(1, { [field]: make(1, "v1") })).json();
      expect(first.updatedAt).toBe((await rowOf("alex", 1)).updatedAt.toISOString());
      vi.setSystemTime(new Date("2026-01-01T00:00:09.417Z"));
      const second = await put(1, { [field]: make(1, "v2"), baseUpdatedAt: first.updatedAt });
      expect(second.status).toBe(200);
      const third = await put(1, { [field]: make(1, "v3"), baseUpdatedAt: (await second.json()).updatedAt });
      expect(third.status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it("with requireExisting, updates a saved record but never puts a removed one back", async () => {
    await put(1, { [field]: make(1, "v1") });
    signedInAs = "sam";
    await put(1, { [field]: make(1, "Sam's") });
    const samBefore = await rowOf("sam", 1);
    signedInAs = "alex";

    const baseUpdatedAt = (await rowOf("alex", 1)).updatedAt.toISOString();
    const saved = await put(1, { [field]: make(1, "v2"), baseUpdatedAt, requireExisting: true });
    expect(saved.status).toBe(200);
    const summary = await saved.json();
    const row = await rowOf("alex", 1);
    expect(summary).toEqual({ clientId: 1, label: row.label, updatedAt: row.updatedAt.toISOString() });
    expect(row.data).toContain("v2");

    const stale = await put(1, {
      [field]: make(1, "v3"),
      baseUpdatedAt: "2000-01-01T00:00:00.000Z",
      requireExisting: true,
    });
    expect(stale.status).toBe(409);

    await send(handlers.DELETE, 1, "DELETE");
    const gone = await put(1, { [field]: make(1, "v3"), baseUpdatedAt: summary.updatedAt, requireExisting: true });
    expect(gone.status).toBe(410);
    expect((await gone.json()).error).toContain("removed from your account");
    expect(await rowOf("alex", 1)).toBeUndefined();
    expect(await rowOf("sam", 1)).toEqual(samBefore);

    // Saving it by hand, without the flag, still puts it back.
    expect((await put(1, { [field]: make(1, "v3"), baseUpdatedAt: summary.updatedAt })).status).toBe(200);
    expect(await rowOf("alex", 1)).toBeDefined();
  });

  it("reports a damaged row instead of serving it", async () => {
    await db.insert(table).values({ userId: "alex", clientId: 9, label: damaged, data: "{not json" });
    const res = await get(9);
    expect(res.status).toBe(422);
    expect((await res.json()).error).toContain("damaged");
  });

  it("deletes only the caller's copy", async () => {
    await put(1, { [field]: make(1) });
    signedInAs = "sam";
    await put(1, { [field]: make(1) });
    expect(await (await send(handlers.DELETE, 1, "DELETE")).json()).toEqual({ success: true });
    expect(await rowOf("sam", 1)).toBeUndefined();
    expect(await rowOf("alex", 1)).toBeDefined();
  });
});

describe.each([
  { name: "/api/flows", list: flowList, table: schema.savedFlows, path: "flows" },
  { name: "/api/rounds", list: roundList, table: schema.savedRounds, path: "rounds" },
])("$name list", ({ list, table, path }) => {
  const getList = () => list.GET(new NextRequest(`https://debate-ai.com/api/${path}`));

  it("lists only the caller's rows, newest first", async () => {
    await db.insert(table).values([
      { userId: "alex", clientId: 1, label: "older", data: "{}", updatedAt: new Date(1_000) },
      { userId: "alex", clientId: 2, label: "newer", data: "{}", updatedAt: new Date(2_000) },
      { userId: "sam", clientId: 3, label: "not mine", data: "{}" },
    ]);
    const rows = (await (await getList()).json()) as { clientId: number }[];
    expect(rows.map((row) => row.clientId)).toEqual([2, 1]);
  });

  it("answers 401 when signed out", async () => {
    signedInAs = null;
    expect((await getList()).status).toBe(401);
  });

  it("answers 503 busy, not 401, when the session lookup fails", async () => {
    lookupFails = true;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await getList();
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBe("5");
    expect(await res.json()).toMatchObject({ busy: true });
  });
});
