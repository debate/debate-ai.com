/**
 * @fileoverview The organization page fetchers the extension's `/org` routes
 * use instead of the web app's server-side D1 reads.
 */
import { describe, expect, it, vi } from "vite-plus/test";

import {
  fetchOrganizationHome,
  fetchOrganizationPost,
  orgPageCount,
  orgPageHref,
  parseOrgPage,
} from "../../../src/lib/organizations/client";

const ORG = { id: "o1", name: "Harker Debate", slug: "harker", logo: null, links: [], isPublic: true, memberCount: 3 };
const VIEWER = { signedIn: true, role: "member", canPublish: true, canManage: false };
const POST = { id: "p1", slug: "hello", title: "Hello", excerpt: "Hi", body: "# Hi", status: "published", author: { id: "u1", name: "Sam", image: null } };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function fetcher(routes: Record<string, () => Response | Promise<Response>>) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const handler = routes[url];
    if (!handler) throw new Error(`unexpected ${url}`);
    return handler();
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

describe("page helpers", () => {
  it("reads ?page= as a positive integer, defaulting to 1", () => {
    expect(parseOrgPage("3")).toBe(3);
    for (const bad of [undefined, null, "", "0", "1", "-2", "2.5", "abc"]) expect(parseOrgPage(bad)).toBe(1);
  });

  it("counts pages, never fewer than one", () => {
    expect(orgPageCount(0)).toBe(1);
    expect(orgPageCount(10)).toBe(1);
    expect(orgPageCount(11)).toBe(2);
    expect(orgPageCount(25, 5)).toBe(5);
    expect(orgPageCount(Number.NaN)).toBe(1);
  });

  it("drops ?page= on the first page", () => {
    expect(orgPageHref("harker", 1)).toBe("/org/harker");
    expect(orgPageHref("harker", 2)).toBe("/org/harker?page=2");
  });
});

describe("fetchOrganizationHome", () => {
  it("returns the org, the viewer's rights and one page of posts, with the cookie", async () => {
    const f = fetcher({
      "/api/organizations/blog/harker": () => json({ organization: ORG, viewer: VIEWER }),
      "/api/organizations/blog/harker/posts?page=2&limit=10": () => json({ posts: [POST], page: 2, total: 21 }),
    });
    const result = await fetchOrganizationHome("harker", 2, f);
    expect(result).toEqual({ status: "ok", org: ORG, viewer: VIEWER, posts: [POST], page: 2, pages: 3 });
    for (const call of f.mock.calls) expect(call[1]).toEqual({ credentials: "include" });
  });

  it("is not-found when the API hides the organization (missing or members-only)", async () => {
    const f = fetcher({
      "/api/organizations/blog/secret": () => json({ error: "No such organization." }, 404),
      "/api/organizations/blog/secret/posts?page=1&limit=10": () => json({ error: "No such organization." }, 404),
    });
    expect(await fetchOrganizationHome("secret", 1, f)).toEqual({ status: "not-found" });
  });

  it("is an error on a server failure, a network failure or an unexpected body", async () => {
    const ok = () => json({ organization: ORG, viewer: VIEWER });
    const list = "/api/organizations/blog/harker/posts?page=1&limit=10";
    expect(await fetchOrganizationHome("harker", 1, fetcher({ "/api/organizations/blog/harker": ok, [list]: () => json({}, 500) }))).toEqual({ status: "error" });
    expect(
      await fetchOrganizationHome("harker", 1, fetcher({ "/api/organizations/blog/harker": ok, [list]: () => Promise.reject(new Error("offline")) })),
    ).toEqual({ status: "error" });
    expect(await fetchOrganizationHome("harker", 1, fetcher({ "/api/organizations/blog/harker": () => json({ nope: 1 }), [list]: () => json({ posts: [] }) }))).toEqual({
      status: "error",
    });
    expect(await fetchOrganizationHome("harker", 1, fetcher({ "/api/organizations/blog/harker": ok, [list]: () => json({ posts: "x" }) }))).toEqual({ status: "error" });
  });

  it("encodes the slug and skips the API for an empty one", async () => {
    const f = fetcher({
      "/api/organizations/blog/a%2Fb": () => json({ error: "x" }, 404),
      "/api/organizations/blog/a%2Fb/posts?page=1&limit=10": () => json({ posts: [] }),
    });
    expect(await fetchOrganizationHome("a/b", 1, f)).toEqual({ status: "not-found" });
    const none = fetcher({});
    expect(await fetchOrganizationHome("", 1, none)).toEqual({ status: "not-found" });
    expect(none).not.toHaveBeenCalled();
  });
});

describe("fetchOrganizationPost", () => {
  const about = "/api/organizations/blog/harker";
  const one = "/api/organizations/blog/harker/posts/hello";

  it("returns the post, its organization and whether the reader may edit it", async () => {
    const f = fetcher({ [about]: () => json({ organization: ORG, viewer: VIEWER }), [one]: () => json({ post: POST, canEdit: true }) });
    expect(await fetchOrganizationPost("harker", "hello", f)).toEqual({ status: "ok", org: ORG, post: POST, canEdit: true });
  });

  it("treats a missing canEdit as false", async () => {
    const f = fetcher({ [about]: () => json({ organization: ORG, viewer: VIEWER }), [one]: () => json({ post: POST }) });
    expect(await fetchOrganizationPost("harker", "hello", f)).toMatchObject({ status: "ok", canEdit: false });
  });

  it("is not-found for a missing post or a draft the reader can't edit", async () => {
    const f = fetcher({ [about]: () => json({ organization: ORG, viewer: VIEWER }), [one]: () => json({ error: "No such post." }, 404) });
    expect(await fetchOrganizationPost("harker", "hello", f)).toEqual({ status: "not-found" });
  });

  it("is an error on a failure or a post without a body", async () => {
    const f = fetcher({ [about]: () => json({}, 503), [one]: () => json({ post: POST }) });
    expect(await fetchOrganizationPost("harker", "hello", f)).toEqual({ status: "error" });
    const g = fetcher({ [about]: () => json({ organization: ORG }), [one]: () => json({ post: { ...POST, body: undefined } }) });
    expect(await fetchOrganizationPost("harker", "hello", g)).toEqual({ status: "error" });
  });

  it("skips the API without both slugs", async () => {
    const none = fetcher({});
    expect(await fetchOrganizationPost("harker", "", none)).toEqual({ status: "not-found" });
    expect(none).not.toHaveBeenCalled();
  });
});
