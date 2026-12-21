/**
 * @fileoverview Every `/api/settings/saved-data/*` verb answers `503 busy`
 * (with `Retry-After`), not 401, when the session lookup itself fails — and
 * the writing verbs (restore `POST`, item `DELETE`) change nothing. A real
 * sign-out still answers 401.
 */

import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
const session: { userId: string | null; lookupFails: boolean } = { userId: "alex", lookupFails: false };

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db, getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => {
  class SessionUnavailableError extends Error {
    constructor() {
      super("Could not look up the session; try again shortly.");
      this.name = "SessionUnavailableError";
    }
  }
  const lookup = () => {
    if (session.lookupFails) throw new SessionUnavailableError();
    return session.userId;
  };
  return {
    getUserIdOrUnavailable: async () => lookup(),
    getSessionOrUnavailable: async () => {
      const id = lookup();
      return id ? { user: { id, name: "Alex", email: `${id}@example.com` } } : null;
    },
  };
});

const savedData = await import("@/app/api/settings/saved-data/route");
const kindRoute = await import("@/app/api/settings/saved-data/[kind]/route");
const moreRoute = await import("@/app/api/settings/saved-data/more/[key]/route");
const recentRoute = await import("@/app/api/settings/saved-data/recent/route");
const toolsRoute = await import("@/app/api/settings/saved-data/tools/route");
const toolCollectionRoute = await import("@/app/api/settings/saved-data/tools/[collection]/route");

const base = "http://localhost/api/settings/saved-data";
const flow = { id: 7, content: "1AC", level: 0, columns: ["1AC"], invert: false, focus: false, index: 0, lastFocus: [], children: [] };

/** Every read verb, one request each, with arguments that pass validation. */
const reads: Array<[string, () => Promise<Response>]> = [
  ["GET saved-data", () => savedData.GET(new NextRequest(base))],
  ["GET saved-data?export=all", () => savedData.GET(new NextRequest(`${base}?export=all`))],
  ["GET [kind]", () => kindRoute.GET(new NextRequest(`${base}/docs`), { params: Promise.resolve({ kind: "docs" }) })],
  ["GET more/[key]", () => moreRoute.GET(new NextRequest(`${base}/more/topicNotes`), { params: Promise.resolve({ key: "topicNotes" }) })],
  ["GET recent", () => recentRoute.GET(new NextRequest(`${base}/recent`))],
  ["GET tools", () => toolsRoute.GET(new NextRequest(`${base}/tools?q=aff`))],
  [
    "GET tools/[collection]",
    () => toolCollectionRoute.GET(new NextRequest(`${base}/tools/judgeProfiles`), { params: Promise.resolve({ collection: "judgeProfiles" }) }),
  ],
];

describe("/api/settings/saved-data/* when the session lookup fails", () => {
  beforeEach(async () => {
    session.userId = "alex";
    session.lookupFails = false;
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values({ id: "alex", name: "alex", email: "alex@example.com", createdAt: now, updatedAt: now });
  });

  it.each(reads)("%s answers 503 busy with Retry-After", async (_name, call) => {
    session.lookupFails = true;
    const res = await call();
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBeTruthy();
  });

  it.each(reads)("%s still answers 401 when signed out", async (_name, call) => {
    session.userId = null;
    expect((await call()).status).toBe(401);
  });

  it.each(reads)("%s answers 200 when signed in", async (_name, call) => {
    expect((await call()).status).toBe(200);
  });

  it("restore POST answers 503 and restores nothing", async () => {
    session.lookupFails = true;
    const res = await savedData.POST(new NextRequest(base, { method: "POST", body: JSON.stringify({ kind: "flows", id: 7, title: "1AC", data: flow }) }));
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBeTruthy();
    expect(await db.select().from(schema.savedFlows)).toEqual([]);

    session.lookupFails = false;
    const ok = await savedData.POST(new NextRequest(base, { method: "POST", body: JSON.stringify({ kind: "flows", id: 7, title: "1AC", data: flow }) }));
    expect(ok.status).toBe(200);
    expect(await db.select().from(schema.savedFlows)).toHaveLength(1);
  });

  it("item DELETE answers 503 and keeps the row", async () => {
    const [doc] = await db.insert(schema.documents).values({ title: "Aff case", content: "<p>a</p>", userId: "alex" }).returning();
    const del = () =>
      kindRoute.DELETE(new NextRequest(`${base}/docs?id=${doc.id}`, { method: "DELETE" }), { params: Promise.resolve({ kind: "docs" }) });

    session.lookupFails = true;
    const res = await del();
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBeTruthy();
    expect(await db.select().from(schema.documents)).toHaveLength(1);

    session.lookupFails = false;
    session.userId = null;
    expect((await del()).status).toBe(401);
    expect(await db.select().from(schema.documents)).toHaveLength(1);
  });
});
