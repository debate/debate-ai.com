/**
 * @fileoverview D1 query tests for the Forums News Feed: sorting (trending,
 * top, new), topic filtering, escaped search, cursor pagination without
 * duplicates or gaps, vote toggling, and soft deletion.
 */

import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import {
  decodeNewsCursor,
  deleteForumNewsStory,
  encodeNewsCursor,
  getForumNewsStory,
  insertForumNewsStory,
  listForumNewsStories,
  toggleForumNewsStoryVote,
} from "../news-queries";

let db: ReturnType<typeof drizzle<typeof schema>>;

const NOW_SEC = 1_766_800_000;

async function seedStory(overrides: Partial<typeof schema.forumNewsStories.$inferInsert> & { id: string; title: string }) {
  const createdAt = overrides.createdAt ?? new Date(NOW_SEC * 1000);
  await db.insert(schema.forumNewsStories).values({
    summary: `Summary for ${overrides.title}`,
    url: "/topics",
    sourceName: "Debate AI",
    topic: "topics",
    authorId: "alex",
    authorName: "Alex",
    voteCount: 0,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  });
}

describe("lib/forums/news-queries", () => {
  beforeEach(async () => {
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date(NOW_SEC * 1000);
    await db.insert(schema.user).values(
      ["alex", "sam", "morgan"].map((id) => ({
        id,
        name: id,
        email: `${id}@example.com`,
        createdAt: now,
        updatedAt: now,
      })),
    );
  });

  it("inserts, reads, filters by topic, and searches with escaped LIKE wildcards", async () => {
    const created = await insertForumNewsStory(db, {
      id: "11111111-1111-4111-8111-111111111111",
      title: "100% Wildcard_Proof Policy Memo",
      summary: "Analysis of the new topic.",
      url: "https://example.org/memo",
      sourceName: "example.org",
      topic: "topics",
      authorId: "alex",
      authorName: "alex",
    });

    await insertForumNewsStory(db, {
      id: "22222222-2222-4222-8222-222222222222",
      title: "Tournament Bid Tracker",
      summary: "Updated weekend bids.",
      url: "/rank",
      sourceName: "Debate AI Rankings",
      topic: "tournaments",
      authorId: "sam",
      authorName: "sam",
    });

    expect((await getForumNewsStory(db, { storyId: created.id }))?.title).toBe("100% Wildcard_Proof Policy Memo");
    expect(await getForumNewsStory(db, { storyId: "bad-id" })).toBeNull();

    const byTopic = await listForumNewsStories(db, { limit: 10, cursor: null, topic: "tournaments", sort: "new" });
    expect(byTopic.stories.map((s) => s.title)).toEqual(["Tournament Bid Tracker"]);

    const literalPercent = await listForumNewsStories(db, { limit: 10, cursor: null, sort: "new", q: "100% Wildcard_" });
    expect(literalPercent.stories.map((s) => s.id)).toEqual([created.id]);

    const noFalseMatch = await listForumNewsStories(db, { limit: 10, cursor: null, sort: "new", q: "100X" });
    expect(noFalseMatch.stories).toEqual([]);
  });

  it("toggles votes per account, computes exact vote counts, and sorts by top and trending", async () => {
    const oldPopular = "33333333-3333-4333-8333-333333333331";
    const freshRising = "33333333-3333-4333-8333-333333333332";
    const freshQuiet = "33333333-3333-4333-8333-333333333333";

    await seedStory({ id: oldPopular, title: "Old Popular", createdAt: new Date((NOW_SEC - 7 * 24 * 3600) * 1000) });
    await seedStory({ id: freshRising, title: "Fresh Rising", createdAt: new Date((NOW_SEC - 1800) * 1000) });
    await seedStory({ id: freshQuiet, title: "Fresh Quiet", createdAt: new Date((NOW_SEC - 1800) * 1000) });

    // 3 votes on oldPopular, 2 on freshRising, 0 on freshQuiet.
    for (const userId of ["alex", "sam", "morgan"]) {
      const res = await toggleForumNewsStoryVote(db, { storyId: oldPopular, userId });
      expect(res.ok).toBe(true);
    }
    for (const userId of ["alex", "sam"]) {
      const res = await toggleForumNewsStoryVote(db, { storyId: freshRising, userId });
      expect(res.ok).toBe(true);
    }

    const top = await listForumNewsStories(db, { limit: 10, cursor: null, sort: "top", viewerId: "alex", now: NOW_SEC });
    expect(top.stories.map((s) => [s.title, s.voteCount, s.viewerHasVoted])).toEqual([
      ["Old Popular", 3, true],
      ["Fresh Rising", 2, true],
      ["Fresh Quiet", 0, false],
    ]);

    const trending = await listForumNewsStories(db, { limit: 10, cursor: null, sort: "trending", now: NOW_SEC });
    expect(trending.stories[0]?.title).toBe("Fresh Rising");
    expect(trending.stories[2]?.title).toBe("Old Popular");

    // Toggle off removes the vote and updates voteCount accurately.
    const unvoted = await toggleForumNewsStoryVote(db, { storyId: freshRising, userId: "alex" });
    expect(unvoted).toEqual({ ok: true, value: { storyId: freshRising, voted: false, voteCount: 1 } });
  });

  it("paginates cleanly without duplicates or skips across new, top, and trending sorts", async () => {
    const ids = [
      "44444444-4444-4444-8444-444444444401",
      "44444444-4444-4444-8444-444444444402",
      "44444444-4444-4444-8444-444444444403",
      "44444444-4444-4444-8444-444444444404",
      "44444444-4444-4444-8444-444444444405",
    ];
    for (let i = 0; i < ids.length; i++) {
      await seedStory({
        id: ids[i],
        title: `Story ${i + 1}`,
        // Intentionally share timestamps and vote counts to test tie-breaking.
        createdAt: new Date((NOW_SEC - Math.floor(i / 2) * 3600) * 1000),
        voteCount: i % 2,
      });
    }

    for (const sort of ["new", "top", "trending"] as const) {
      const seen: string[] = [];
      let cursor = null;
      for (let guard = 0; guard < 10; guard++) {
        const page = await listForumNewsStories(db, { limit: 2, cursor, sort, now: NOW_SEC });
        seen.push(...page.stories.map((s) => s.id));
        if (!page.nextCursor) break;
        const decoded = decodeNewsCursor(page.nextCursor, sort);
        expect(decoded.ok).toBe(true);
        cursor = decoded.ok ? decoded.value : null;
      }
      expect(seen).toHaveLength(ids.length);
      expect(new Set(seen).size).toBe(ids.length);
    }

    // Mismatched cursor kinds are rejected.
    const topCursor = encodeNewsCursor({ kind: "top", votes: 1, at: NOW_SEC, id: ids[0] });
    expect(decodeNewsCursor(topCursor, "new").ok).toBe(false);
    expect(decodeNewsCursor(topCursor, "trending").ok).toBe(false);
    expect(decodeNewsCursor("%%%bad%%%", "new").ok).toBe(false);
  });

  it("enforces author/moderator permissions on soft-delete and hides deleted stories", async () => {
    const id = "55555555-5555-4555-8555-555555555555";
    await seedStory({ id, title: "Removable Story", authorId: "alex", authorName: "alex" });

    const forbidden = await deleteForumNewsStory(db, { storyId: id, userId: "sam", canModerate: false });
    expect(forbidden).toMatchObject({ ok: false, status: 403 });

    const removedByMod = await deleteForumNewsStory(db, { storyId: id, userId: "sam", canModerate: true });
    expect(removedByMod).toEqual({ ok: true, value: { id } });

    expect(await getForumNewsStory(db, { storyId: id })).toBeNull();
    const after = await listForumNewsStories(db, { limit: 10, cursor: null, sort: "new" });
    expect(after.stories).toEqual([]);
  });
});
