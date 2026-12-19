/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ forums: vi.fn() }));
vi.mock("@debate-ai/comments/forums/client", () => ({ fetchForumThreads: mocks.forums }));

import { SITE_NEWS_PER_SOURCE, useSiteNews } from "../../../src/lib/hooks/useSiteNews";
import { jsonResponse, mockFetch } from "../../helpers/dom";
import { flush, renderHook } from "../../helpers/render-hook";

const ROUND = ["v1", "Title", "2021-11-05", "ch", 0, "", 1, "Dartmouth", "Finals", "Dartmouth SV", "Michigan PR"];
const FILE = { id: 9, fileName: "NC.docx", school: "Harvard", team: "AB", caselistLabel: "HS", cardCount: 3, side: "Neg", ingestedAt: 1700000000 };
const THREAD = {
  id: "t1",
  title: "Topic thoughts",
  excerpt: "What do you think?",
  replyCount: 0,
  createdAt: 1700000000,
  lastActivityAt: 1700000000,
  author: { name: "Ann" },
};

beforeEach(() => {
  mocks.forums.mockResolvedValue({ threads: [THREAD] });
});
afterEach(() => vi.clearAllMocks());

describe("useSiteNews", () => {
  it("merges rounds, files and forum threads", async () => {
    const { calls } = mockFetch([
      { match: "/api/videos", respond: { videos: [ROUND] } },
      { match: "/api/caselist-documents", respond: { documents: [FILE] } },
    ]);
    const { result } = await renderHook(() => useSiteNews());
    await flush();
    expect(result.current.map((item) => item.id)).toEqual(["round-v1", "file-9", "forum-t1-1700000000"]);
    expect(result.current.map((item) => item.category)).toEqual(["rounds", "files", "forums"]);
    expect(result.current[0].title).toBe("New round: Dartmouth SV vs Michigan PR");

    const videosUrl = new URL(calls.find((c) => c.url.startsWith("/api/videos"))!.url, "http://x");
    expect(Object.fromEntries(videosUrl.searchParams)).toEqual({ source: "round", sort: "Recency", limit: String(SITE_NEWS_PER_SOURCE) });
    expect(calls.some((c) => c.url === `/api/caselist-documents?recent=1&limit=${SITE_NEWS_PER_SOURCE}`)).toBe(true);
    expect(mocks.forums).toHaveBeenCalledWith({ limit: SITE_NEWS_PER_SOURCE });
  });

  it("adds published organization posts with their attribution", async () => {
    const { calls } = mockFetch([
      {
        match: "/api/organizations/blog/feed",
        respond: {
          posts: [
            {
              id: "p1",
              slug: "hello",
              title: "Hello from Lincoln",
              excerpt: "First post",
              publishedAt: 1700000100,
              organization: { name: "Lincoln High", slug: "lincoln", logo: null },
            },
          ],
        },
      },
    ]);
    const { result } = await renderHook(() => useSiteNews());
    await flush();
    const org = result.current.find((item) => item.category === "organizations");
    expect(org).toMatchObject({
      id: "org-post-p1",
      href: "/org/lincoln/posts/hello",
      source: { name: "Lincoln High", href: "/org/lincoln" },
    });
    expect(calls.some((c) => c.url.startsWith("/api/organizations/blog/feed?limit="))).toBe(true);
  });

  it("is empty until the requests settle", async () => {
    const pending: Array<(value: Response) => void> = [];
    globalThis.fetch = vi.fn(() => new Promise<Response>((resolve) => pending.push(resolve))) as unknown as typeof fetch;
    const { result } = await renderHook(() => useSiteNews());
    expect(result.current).toEqual([]);
    for (const release of pending) release(jsonResponse({}));
    await flush();
    expect(result.current.map((item) => item.id)).toEqual(["forum-t1-1700000000"]);
  });

  it("skips a source that fails and keeps the others", async () => {
    mockFetch([
      { match: "/api/videos", respond: {}, status: 500 },
      { match: "/api/caselist-documents", respond: { documents: [FILE] } },
    ]);
    mocks.forums.mockRejectedValue(new Error("forum down"));
    const { result } = await renderHook(() => useSiteNews());
    await flush();
    expect(result.current.map((item) => item.id)).toEqual(["file-9"]);
  });

  it("treats a network error or malformed bodies as no news", async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).startsWith("/api/videos")) throw new Error("offline");
      return jsonResponse({});
    }) as unknown as typeof fetch;
    mocks.forums.mockResolvedValue({});
    const { result } = await renderHook(() => useSiteNews());
    await flush();
    expect(result.current).toEqual([]);
  });

  it("does not update after unmount and aborts its requests", async () => {
    let signal: AbortSignal | undefined;
    let release!: (value: Response) => void;
    globalThis.fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>((resolve) => (release = resolve));
    }) as unknown as typeof fetch;
    const { result, unmount } = await renderHook(() => useSiteNews());
    await unmount();
    expect(signal!.aborted).toBe(true);
    release(jsonResponse({ videos: [ROUND] }));
    await flush();
    expect(result.current).toEqual([]);
  });
});
