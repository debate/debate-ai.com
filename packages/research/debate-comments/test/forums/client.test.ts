/**
 * @fileoverview The forum UI's three calls, driven through an injected `fetch`.
 *
 * The point of the client being a module of its own is that this is testable
 * without a DOM: what each call sends, what it does with a failed response, and
 * — the part that is easy to get wrong — that the server's own error message is
 * shown to the reader verbatim rather than replaced by a generic one.
 */

import { describe, expect, it, vi } from "vite-plus/test";

import {
  createForumReply,
  createForumThread,
  deleteForumReply,
  deleteForumThread,
  editForumReply,
  fetchForumReplies,
  fetchForumReports,
  fetchForumThread,
  fetchForumThreads,
  markForumChannelRead,
  markForumThreadRead,
  reportForumPost,
  setForumReportStatus,
  toggleForumReaction,
  toggleForumThreadLike,
  updateForumThread,
} from "../../src/forums/client";
import {
  DEFAULT_FEED_LIMIT,
  MAX_FEED_LIMIT,
  type ForumFeedResponse,
  type ForumThreadDetail,
} from "../../src/forums/types";

/** A `fetch` that records its calls and answers with `body`. */
function stubFetch(body: unknown, init: { ok?: boolean; status?: number; text?: string } = {}) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const impl = vi.fn(async (url: string | URL | Request, options?: RequestInit) => {
    calls.push({ url: String(url), init: options });
    return {
      ok: init.ok ?? true,
      status: init.status ?? 200,
      json: async () => {
        if (init.text) throw new SyntaxError("not json");
        return body;
      },
    } as Response;
  });
  return { impl: impl as unknown as typeof fetch, calls };
}

const EMPTY_FEED: ForumFeedResponse = {
  threads: [],
  viewer: null,
  nextCursor: null,
  category: null,
  sort: "active",
};

const THREAD: ForumThreadDetail = {
  id: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
  title: "Worth a round?",
  excerpt: "Front, please.",
  body: "Front, please.",
  category: "policy",
  likeCount: 0,
  viewerHasLiked: false,
  author: { id: "u1", name: "Ada", imageUrl: null },
  replyCount: 0,
  createdAt: 1_700_000_000,
  lastActivityAt: 1_700_000_000,
};

describe("fetchForumThreads", () => {
  it("asks for the default page and sends no cursor on the first read", async () => {
    const { impl, calls } = stubFetch(EMPTY_FEED);

    await fetchForumThreads({ fetchImpl: impl });

    expect(calls[0].url).toBe(`/api/forums?limit=${DEFAULT_FEED_LIMIT}`);
    expect(calls[0].init?.method).toBeUndefined();
    expect(calls[0].init?.headers).toEqual({});
  });

  it("resumes from a cursor when it has one", async () => {
    const { impl, calls } = stubFetch(EMPTY_FEED);

    await fetchForumThreads({ limit: 10, cursor: "MTcwMDAwMDAwMC5hYmM", fetchImpl: impl });

    expect(calls[0].url).toBe("/api/forums?limit=10&cursor=MTcwMDAwMDAwMC5hYmM");
  });

  it("clamps a nonsense page size rather than spending a request on it", async () => {
    const { impl, calls } = stubFetch(EMPTY_FEED);

    await fetchForumThreads({ limit: 0, fetchImpl: impl });
    expect(calls[0].url).toContain(`limit=1`);

    await fetchForumThreads({ limit: 10_000, fetchImpl: impl });
    expect(calls[1].url).toContain(`limit=${MAX_FEED_LIMIT}`);
  });

  it("returns the feed as the server sent it", async () => {
    const { impl } = stubFetch({
      ...EMPTY_FEED,
      viewer: { id: "u1", name: "Ada", imageUrl: null },
    });

    const feed = await fetchForumThreads({ fetchImpl: impl });
    expect(feed.viewer?.name).toBe("Ada");
    expect(feed.threads).toEqual([]);
  });

  it("shows the server's own error message", async () => {
    const { impl } = stubFetch({ error: "That is not a page of the forum." }, { ok: false, status: 400 });

    await expect(fetchForumThreads({ fetchImpl: impl })).rejects.toThrow(
      "That is not a page of the forum.",
    );
  });

  it("falls back to its own wording when the error body is not JSON", async () => {
    const { impl } = stubFetch(null, { ok: false, status: 502, text: "not json" });

    await expect(fetchForumThreads({ fetchImpl: impl })).rejects.toThrow("Could not load the latest news.");
  });
});

describe("fetchForumThread", () => {
  it("addresses the thread by id", async () => {
    const { impl, calls } = stubFetch(THREAD);

    await fetchForumThread(THREAD.id, { fetchImpl: impl });

    expect(calls[0].url).toBe(`/api/forums/${THREAD.id}`);
  });

  it("escapes an id it did not expect, rather than splicing it into the path", async () => {
    const { impl, calls } = stubFetch(THREAD);

    await fetchForumThread("a/../b", { fetchImpl: impl });

    expect(calls[0].url).toBe("/api/forums/a%2F..%2Fb");
  });
});

describe("createForumThread", () => {
  it("posts the title and the post as JSON, trimmed", async () => {
    const { impl, calls } = stubFetch(THREAD);

    await createForumThread({ title: "  Worth a round?  ", body: " Front, please. ", fetchImpl: impl });

    expect(calls[0].url).toBe("/api/forums");
    expect(calls[0].init?.method).toBe("POST");
    expect(calls[0].init?.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({
      title: "Worth a round?",
      body: "Front, please.",
    });
  });

  it("shows the reason the server refused the post", async () => {
    const { impl } = stubFetch({ error: "A thread needs a title." }, { ok: false, status: 400 });

    await expect(createForumThread({ title: "", body: "x", fetchImpl: impl })).rejects.toThrow(
      "A thread needs a title.",
    );
  });
});

describe("categories, orders and thread likes", () => {
  it("sends the board and the order when asked for them", async () => {
    const { impl, calls } = stubFetch(EMPTY_FEED);

    await fetchForumThreads({ fetchImpl: impl, category: "policy", sort: "top" });

    expect(calls[0].url).toBe(`/api/forums?limit=${DEFAULT_FEED_LIMIT}&category=policy&sort=top`);
  });

  it("files a new thread under the chosen board", async () => {
    const { impl, calls } = stubFetch(THREAD);

    await createForumThread({ fetchImpl: impl, title: " T ", body: " B ", category: "policy" });

    expect(JSON.parse(String(calls[0].init?.body))).toEqual({
      title: "T",
      body: "B",
      category: "policy",
    });
  });

  it("leaves the board out when none was picked, so the server's default applies", async () => {
    const { impl, calls } = stubFetch(THREAD);

    await createForumThread({ fetchImpl: impl, title: "T", body: "B" });

    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ title: "T", body: "B" });
  });

  it("toggles a thread like with a POST to the thread's like route", async () => {
    const { impl, calls } = stubFetch({ liked: true, likeCount: 3 });

    const result = await toggleForumThreadLike(THREAD.id, { fetchImpl: impl });

    expect(calls[0].url).toBe(`/api/forums/${THREAD.id}/like`);
    expect(calls[0].init?.method).toBe("POST");
    expect(result).toEqual({ liked: true, likeCount: 3 });
  });

  it("shows the server's reason when a like is refused", async () => {
    const { impl } = stubFetch({ error: "Sign in to like threads." }, { ok: false, status: 401 });

    await expect(toggleForumThreadLike(THREAD.id, { fetchImpl: impl })).rejects.toThrow(
      "Sign in to like threads.",
    );
  });

  it("sends a trimmed search with the feed, and leaves an empty one out", async () => {
    const { impl, calls } = stubFetch(EMPTY_FEED);

    await fetchForumThreads({ fetchImpl: impl, q: "  kritik " });
    await fetchForumThreads({ fetchImpl: impl, q: "   " });

    expect(new URL(calls[0].url, "http://x").searchParams.get("q")).toBe("kritik");
    expect(new URL(calls[1].url, "http://x").searchParams.has("q")).toBe(false);
  });
});

describe("forum community calls", () => {
  const id = THREAD.id;

  it("edits, moderates and deletes a thread", async () => {
    const { impl, calls } = stubFetch(THREAD);
    await updateForumThread(id, { pinned: true }, { fetchImpl: impl });
    expect(calls[0]).toMatchObject({ url: `/api/forums/${id}`, init: { method: "PATCH" } });
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ pinned: true });

    const deleted = stubFetch(undefined, { status: 204 });
    await expect(deleteForumThread(id, { fetchImpl: deleted.impl })).resolves.toBeUndefined();
    expect(deleted.calls[0]).toMatchObject({ url: `/api/forums/${id}`, init: { method: "DELETE" } });
  });

  it("reads, posts, edits and deletes replies on the thread's replies route", async () => {
    const { impl, calls } = stubFetch({ replies: [], viewer: null, truncated: false, locked: false });
    await fetchForumReplies(id, { fetchImpl: impl });
    await createForumReply(id, { body: "  hi  ", parentId: "r1" }, { fetchImpl: impl });
    await createForumReply(id, { body: "top" }, { fetchImpl: impl });
    await editForumReply(id, "r1", " fixed ", { fetchImpl: impl });
    await deleteForumReply(id, "r1", { fetchImpl: impl });

    expect(calls.map((call) => [call.init?.method ?? "GET", call.url])).toEqual([
      ["GET", `/api/forums/${id}/replies`],
      ["POST", `/api/forums/${id}/replies`],
      ["POST", `/api/forums/${id}/replies`],
      ["PATCH", `/api/forums/${id}/replies/r1`],
      ["DELETE", `/api/forums/${id}/replies/r1`],
    ]);
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({ body: "hi", parentId: "r1" });
    expect(JSON.parse(String(calls[2].init?.body))).toEqual({ body: "top", parentId: null });
    expect(JSON.parse(String(calls[3].init?.body))).toEqual({ body: "fixed" });
  });

  it("toggles a reaction", async () => {
    const { impl, calls } = stubFetch({ targetType: "reply", targetId: "r1", reactions: [] });
    await toggleForumReaction({ targetType: "reply", targetId: "r1", emoji: "🔥" }, { fetchImpl: impl });
    expect(calls[0].url).toBe("/api/forums/reactions");
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ targetType: "reply", targetId: "r1", emoji: "🔥" });
  });

  it("marks a thread, a channel, or everything read", async () => {
    const { impl, calls } = stubFetch({ unreadByCategory: {} });
    await markForumThreadRead(id, { fetchImpl: impl });
    await markForumChannelRead("policy", { fetchImpl: impl });
    await markForumChannelRead(null, { fetchImpl: impl });

    expect(calls[0].url).toBe(`/api/forums/${id}/read`);
    expect(calls[1].url).toBe("/api/forums/read");
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({ category: "policy" });
    expect(JSON.parse(String(calls[2].init?.body))).toEqual({});
  });

  it("files reports and drives the moderators' queue", async () => {
    const { impl, calls } = stubFetch({ id: "rep", duplicate: false, reports: [], status: "resolved" });
    await reportForumPost({ targetType: "thread", targetId: id, reason: "spam" }, { fetchImpl: impl });
    await fetchForumReports("all", { fetchImpl: impl });
    await setForumReportStatus("rep", "resolved", { fetchImpl: impl });

    expect(calls.map((call) => [call.init?.method ?? "GET", call.url])).toEqual([
      ["POST", "/api/forums/reports"],
      ["GET", "/api/forums/reports?status=all"],
      ["PATCH", "/api/forums/reports"],
    ]);
    expect(JSON.parse(String(calls[2].init?.body))).toEqual({ id: "rep", status: "resolved" });
  });

  it("shows the server's reason when a community call is refused", async () => {
    const { impl } = stubFetch({ error: "This thread is locked. New replies are closed." }, { ok: false, status: 403 });
    await expect(createForumReply(id, { body: "x" }, { fetchImpl: impl })).rejects.toThrow("This thread is locked.");
  });
});
