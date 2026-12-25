/**
 * @fileoverview GET/PUT `/api/card-ratings` against a real SQLite schema:
 * signed-out readers still get aggregates, missing keys 400, and a signed-in
 * PUT stores a 1–5 star rating.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { freshSchemaDb } from "@/lib/database/__tests__/schema-sql";
import * as schema from "@/lib/database/schema";
import { corpusCardRatingKey } from "../keys";

type Db = Awaited<ReturnType<typeof freshSchemaDb>>;

let db: Db;
let userId: string | null = null;

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  getCloudflareContext: () => undefined,
}));
vi.mock("@/lib/auth/session", () => ({
  getUserId: async () => userId,
}));

const route = await import("@/app/api/card-ratings/route");
const key = corpusCardRatingKey(42);

beforeEach(async () => {
  db = await freshSchemaDb();
  userId = null;
  const now = new Date();
  await db.insert(schema.user).values({
    id: "ana",
    name: "Ana",
    email: "ana@example.com",
    createdAt: now,
    updatedAt: now,
  });
});

describe("GET /api/card-ratings", () => {
  it("returns an empty summary for an unrated card", async () => {
    const res = await route.GET(new NextRequest(`https://debate-ai.com/api/card-ratings?key=${key}`));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ cardKey: key, ratingCount: 0 });
  });

  it("reads a batch of keys", async () => {
    const res = await route.GET(new NextRequest(`https://debate-ai.com/api/card-ratings?keys=${key},missing`));
    expect(res.status).toBe(200);
    expect(await res.json()).toHaveProperty("ratings");
  });

  it("asks for key= or keys= when neither is present", async () => {
    const res = await route.GET(new NextRequest("https://debate-ai.com/api/card-ratings"));
    expect(res.status).toBe(400);
  });
});

describe("PUT /api/card-ratings", () => {
  it("requires sign-in", async () => {
    const res = await route.PUT(
      new NextRequest("https://debate-ai.com/api/card-ratings", {
        method: "PUT",
        body: JSON.stringify({ cardKey: key, stars: 3 }),
      }),
    );
    expect(res.status).toBe(401);
  });

  it("stores a signed-in rating and returns the aggregate", async () => {
    userId = "ana";
    const res = await route.PUT(
      new NextRequest("https://debate-ai.com/api/card-ratings", {
        method: "PUT",
        body: JSON.stringify({ cardKey: key, stars: 4 }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ viewerStars: 4, ratingCount: 1 });
  });

  it("rejects a non-JSON body and an out-of-range star count", async () => {
    userId = "ana";
    const badJson = await route.PUT(
      new NextRequest("https://debate-ai.com/api/card-ratings", { method: "PUT", body: "nope" }),
    );
    expect(badJson.status).toBe(400);
    const badStars = await route.PUT(
      new NextRequest("https://debate-ai.com/api/card-ratings", {
        method: "PUT",
        body: JSON.stringify({ cardKey: key, stars: 9 }),
      }),
    );
    expect(badStars.status).toBe(400);
  });
});
