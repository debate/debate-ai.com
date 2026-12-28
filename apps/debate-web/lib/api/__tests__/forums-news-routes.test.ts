/**
 * @fileoverview Route tests for `/api/forums/news`, `/api/forums/news/[storyId]`,
 * and `/api/forums/news/[storyId]/vote` against a real SQLite database.
 */

import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { resetSchemaGuards } from "@/lib/database/schema-guard";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = null;
let sessionFails = false;
let canEditContent = false;

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
}));
vi.mock("@/lib/auth/session", () => ({
  getUserId: async () => {
    if (sessionFails) throw new Error("session lookup failed");
    return signedInAs;
  },
}));
vi.mock("@/lib/auth/admin", () => ({
  getStaffAccess: async () => ({ canEditContent }),
}));

const feedRoute = await import("@/app/api/forums/news/route");
const storyRoute = await import("@/app/api/forums/news/[storyId]/route");
const voteRoute = await import("@/app/api/forums/news/[storyId]/vote/route");

const baseUrl = "https://debate-ai.com/api/forums/news";
const list = (query = "") => feedRoute.GET(new NextRequest(`${baseUrl}${query ? `?${query}` : ""}`));
const share = (body: unknown) =>
  feedRoute.POST(
    new NextRequest(baseUrl, {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const ctx = (storyId: string) => ({ params: Promise.resolve({ storyId }) });
const getStory = (id: string) => storyRoute.GET(new NextRequest(`${baseUrl}/${id}`), ctx(id));
const removeStory = (id: string) => storyRoute.DELETE(new NextRequest(`${baseUrl}/${id}`, { method: "DELETE" }), ctx(id));
const vote = (id: string) => voteRoute.POST(new NextRequest(`${baseUrl}/${id}/vote`, { method: "POST" }), ctx(id));

describe("/api/forums/news", () => {
  beforeEach(async () => {
    resetSchemaGuards();
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(
      ["alex", "sam"].map((id) => ({
        id,
        name: id,
        email: `${id}@example.com`,
        createdAt: now,
        updatedAt: now,
      })),
    );
    signedInAs = null;
    sessionFails = false;
    canEditContent = false;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("serves a public feed even when session lookup throws", async () => {
    sessionFails = true;
    const res = await list();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ stories: [], viewer: null, sort: "trending" });
  });

  it("rejects bad cursors, topics, invalid JSON, unsafe URLs, and signed-out writes", async () => {
    expect((await list("cursor=%%%")).status).toBe(400);
    expect((await list("topic=invalid")).status).toBe(400);
    expect((await share({ title: "T", summary: "S" })).status).toBe(401);

    signedInAs = "alex";
    expect((await share("{bad json")).status).toBe(400);
    expect((await share({ summary: "Missing title" })).status).toBe(400);
    expect((await share({ title: "Missing summary" })).status).toBe(400);
    expect((await share({ title: "Unsafe link", summary: "Nope", url: "javascript:alert(1)" })).status).toBe(400);
    expect((await share({ title: "Bad topic", summary: "Nope", topic: "nonsense" })).status).toBe(400);
  });

  it("shares stories, toggles votes, enforces delete permissions, and rate limits", async () => {
    signedInAs = "alex";
    const createdRes = await share({
      title: "  Policy Topic Update  ",
      summary: "  Core Aff and Neg arguments for the season.  ",
      url: "https://www.brookings.edu/articles/debate-topic",
      topic: "topics",
    });
    expect(createdRes.status).toBe(201);
    const created = await createdRes.json();
    expect(created).toMatchObject({
      title: "Policy Topic Update",
      sourceName: "brookings.edu",
      topic: "topics",
      voteCount: 0,
    });

    // Signed-out vote returns 401.
    signedInAs = null;
    expect((await vote(created.id)).status).toBe(401);

    // Signed-in vote toggles on and off cleanly.
    signedInAs = "sam";
    expect(await (await vote(created.id)).json()).toEqual({
      storyId: created.id,
      voted: true,
      voteCount: 1,
    });
    expect(await (await getStory(created.id)).json()).toMatchObject({
      id: created.id,
      voteCount: 1,
      viewerHasVoted: true,
    });
    expect(await (await vote(created.id)).json()).toEqual({
      storyId: created.id,
      voted: false,
      voteCount: 0,
    });
    expect((await vote(crypto.randomUUID())).status).toBe(404);

    // Non-author cannot delete; author can.
    expect((await removeStory(created.id)).status).toBe(403);
    signedInAs = "alex";
    expect((await removeStory(created.id)).status).toBe(204);
    expect((await getStory(created.id)).status).toBe(404);

    // Rate limit kicks in after 5 stories in 15 minutes (1 already inserted above).
    for (let i = 0; i < 4; i++) {
      expect((await share({ title: `Story ${i}`, summary: "Summary" })).status).toBe(201);
    }
    expect((await share({ title: "Story 6", summary: "Too fast" })).status).toBe(429);
  });
});
