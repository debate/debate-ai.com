import { describe, expect, it, vi } from "vite-plus/test";

import {
  applyNewsVoteUpdate,
  createForumNewsStory,
  deleteForumNewsStory,
  fetchForumNewsStories,
  toggleForumNewsVote,
} from "../../src/forums/news-client";
import type { ForumNewsStory } from "../../src/forums/news-types";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function story(id: string, overrides: Partial<ForumNewsStory> = {}): ForumNewsStory {
  return {
    id,
    title: `Story ${id}`,
    summary: `Summary ${id}`,
    url: "/topics",
    sourceName: "Debate AI",
    topic: "topics",
    author: { id: "u1", name: "Alex", imageUrl: null },
    voteCount: 3,
    viewerHasVoted: false,
    featured: false,
    createdAt: 1_766_700_000,
    ...overrides,
  };
}

describe("Forums News Feed client", () => {
  it("builds clamped query parameters when fetching stories", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({ stories: [], viewer: null, nextCursor: null, topic: "research", sort: "top" }),
    );

    const result = await fetchForumNewsStories({
      limit: 500,
      cursor: "cur-1",
      topic: "research",
      sort: "top",
      q: "  caselist  ",
      fetchImpl,
    });

    expect(result.sort).toBe("top");
    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/forums/news?limit=50&cursor=cur-1&topic=research&sort=top&q=caselist",
      expect.any(Object),
    );
  });

  it("posts trimmed story fields and surfaces server errors", async () => {
    const created = story("s1");
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(created, 201))
      .mockResolvedValueOnce(jsonResponse({ error: "Sign in to share a story." }, 401));

    const out = await createForumNewsStory({
      title: "  Story s1  ",
      summary: "  Summary s1  ",
      url: "  /topics  ",
      sourceName: "  Debate AI  ",
      topic: "topics",
      fetchImpl,
    });
    expect(out.id).toBe("s1");
    expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body))).toEqual({
      title: "Story s1",
      summary: "Summary s1",
      url: "/topics",
      sourceName: "Debate AI",
      topic: "topics",
    });

    await expect(
      createForumNewsStory({ title: "A", summary: "B", fetchImpl }),
    ).rejects.toThrow("Sign in to share a story.");
  });

  it("toggles votes and deletes stories", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ storyId: "s1", voted: true, voteCount: 4 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const vote = await toggleForumNewsVote("s1", { fetchImpl });
    expect(vote).toEqual({ storyId: "s1", voted: true, voteCount: 4 });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe("/api/forums/news/s1/vote");

    await deleteForumNewsStory("s1", { fetchImpl });
    expect(fetchImpl.mock.calls[1]?.[0]).toBe("/api/forums/news/s1");
    expect(fetchImpl.mock.calls[1]?.[1]?.method).toBe("DELETE");
  });

  it("applies vote updates immutably to a story list", () => {
    const list = [story("s1", { voteCount: 3, viewerHasVoted: false }), story("s2", { voteCount: 1, viewerHasVoted: true })];
    const updated = applyNewsVoteUpdate(list, { storyId: "s1", voted: true, voteCount: 4 });
    expect(updated[0]).toMatchObject({ id: "s1", voteCount: 4, viewerHasVoted: true });
    expect(updated[1]).toBe(list[1]);
    expect(list[0].voteCount).toBe(3);
  });
});
