/** @vitest-environment jsdom */
/**
 * @fileoverview The `/org` pages for hosts without the Worker: each reads
 * `/api/organizations/blog/<slug>` with the session cookie and renders the
 * same view the web app's server page does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ params: {} as Record<string, string | undefined>, search: "" }));

vi.mock("next/navigation", () => ({
  useParams: () => mocks.params,
  useSearchParams: () => new URLSearchParams(mocks.search),
  usePathname: () => "/",
}));

import { APP_ROUTES } from "../../../src/routes";
import { resolveRoute } from "../../../src/host/AppRouter";
import OrgHomeRoute from "../../../src/routes/_client/OrgHomeRoute";
import OrgManageRoute from "../../../src/routes/_client/OrgManageRoute";
import OrgPostRoute from "../../../src/routes/_client/OrgPostRoute";
import { bodyText, cleanup, flush, jsonResponse, mount } from "../../helpers/dom";

const ORG = {
  id: "o1",
  name: "Harker Debate",
  slug: "harker",
  logo: null,
  description: "Speech and debate at Harker.",
  website: null,
  location: "San Jose",
  links: [],
  isPublic: true,
  membersCanPublish: false,
  hasProfile: true,
  memberCount: 3,
  createdAt: 1_700_000_000,
  updatedAt: 1_700_000_000,
};
const POST = {
  id: "p1",
  slug: "hello",
  title: "Season opener",
  excerpt: "We're back.",
  coverImage: null,
  status: "published",
  publishedAt: 1_700_000_000,
  createdAt: 1_700_000_000,
  updatedAt: 1_700_000_000,
  author: { id: "u1", name: "Sam", image: null },
  body: "We're **back**.\n\n<script>alert(1)</script>",
};

let fetchSpy: ReturnType<typeof vi.fn>;

function answer(handler: (url: string) => Response | Promise<Response>) {
  fetchSpy = vi.fn(async (input: RequestInfo | URL) => handler(String(input)));
  vi.stubGlobal("fetch", fetchSpy);
}

beforeEach(() => {
  mocks.params = { slug: "harker" };
  mocks.search = "";
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("route table", () => {
  it("resolves the three organization pages to client routes", () => {
    expect(resolveRoute(APP_ROUTES, "/org/harker")?.params).toEqual({ slug: "harker" });
    expect(resolveRoute(APP_ROUTES, "/org/harker/posts/hello")?.params).toEqual({ slug: "harker", postSlug: "hello" });
    expect(resolveRoute(APP_ROUTES, "/org/harker/manage")?.route.pattern).toBe("/org/[slug]/manage");
  });
});

describe("OrgHomeRoute", () => {
  it("shows the About section, News and the Write link for a member who may publish", async () => {
    answer((url) =>
      url.includes("/posts")
        ? jsonResponse({ posts: [POST], page: 2, total: 25 })
        : jsonResponse({ organization: ORG, viewer: { signedIn: true, role: "member", canPublish: true, canManage: false } }),
    );
    mocks.search = "page=2";
    mount(<OrgHomeRoute />);
    expect(bodyText()).toContain("Loading…");
    await flush();
    expect(fetchSpy).toHaveBeenCalledWith("/api/organizations/blog/harker/posts?page=2&limit=10", { credentials: "include" });
    const text = bodyText();
    expect(text).toContain("Harker Debate");
    expect(text).toContain("3 members · San Jose");
    expect(text).toContain("Season opener");
    expect(text).toContain("Page 2 of 3");
    expect(document.querySelector('a[href="/org/harker/manage"]')?.textContent).toBe("Write a post");
    expect(document.querySelector('a[href="/org/harker"]')?.textContent).toContain("Newer");
    expect(document.querySelector('a[href="/org/harker?page=3"]')?.textContent).toContain("Older");
    expect(document.querySelector('a[href="/org/harker/posts/hello"]')).not.toBeNull();
  });

  it("warns members that a private page is members-only and hides Manage from readers", async () => {
    answer((url) =>
      url.includes("/posts")
        ? jsonResponse({ posts: [], page: 1, total: 0 })
        : jsonResponse({ organization: { ...ORG, isPublic: false }, viewer: { signedIn: true, role: "member", canPublish: false, canManage: false } }),
    );
    mount(<OrgHomeRoute />);
    await flush();
    expect(bodyText()).toContain("only visible to members of Harker Debate");
    expect(bodyText()).toContain("has not published any posts yet");
    expect(document.querySelector('a[href="/org/harker/manage"]')).toBeNull();
    expect(document.querySelector('nav[aria-label="Pagination"]')).toBeNull();
  });

  it("says not found when the API hides the organization", async () => {
    answer(() => jsonResponse({ error: "No such organization." }, 404));
    mount(<OrgHomeRoute />);
    await flush();
    expect(bodyText()).toContain("Organization not found");
  });

  it("shows an error when the API can't be reached", async () => {
    answer(() => Promise.reject(new Error("offline")));
    mount(<OrgHomeRoute />);
    await flush();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Couldn’t load this organization");
  });
});

describe("OrgPostRoute", () => {
  beforeEach(() => {
    mocks.params = { slug: "harker", postSlug: "hello" };
  });

  it("renders the post's Markdown safely, with the Edit link for its author", async () => {
    answer((url) =>
      url.endsWith("/posts/hello") ? jsonResponse({ post: POST, canEdit: true }) : jsonResponse({ organization: ORG, viewer: { signedIn: true } }),
    );
    mount(<OrgPostRoute />);
    await flush();
    expect(document.querySelector("h1")?.textContent).toBe("Season opener");
    expect(document.querySelector("article strong")?.textContent).toBe("back");
    expect(document.querySelector("article script")).toBeNull();
    expect(document.querySelector('a[href="/org/harker"]')?.textContent).toBe("Harker Debate");
    expect(document.querySelector('a[href="/org/harker/manage?post=hello"]')?.textContent).toBe("Edit this post");
  });

  it("marks a draft and leaves out Edit for readers who can't edit", async () => {
    answer((url) =>
      url.endsWith("/posts/hello")
        ? jsonResponse({ post: { ...POST, status: "draft", publishedAt: null }, canEdit: false })
        : jsonResponse({ organization: ORG, viewer: { signedIn: true } }),
    );
    mount(<OrgPostRoute />);
    await flush();
    expect(bodyText()).toContain("This post is a draft.");
    expect(bodyText()).toContain("Not published");
    expect(bodyText()).not.toContain("Edit this post");
  });

  it("says not found for a missing post", async () => {
    answer((url) => (url.endsWith("/posts/hello") ? jsonResponse({ error: "No such post." }, 404) : jsonResponse({ organization: ORG })));
    mount(<OrgPostRoute />);
    await flush();
    expect(bodyText()).toContain("Post not found");
  });
});

describe("OrgManageRoute", () => {
  it("mounts the publishing desk for the slug in the address", async () => {
    answer(() => jsonResponse({ organization: ORG, viewer: { signedIn: false, role: null, canPublish: false, canManage: false } }));
    mount(<OrgManageRoute />);
    await flush();
    expect(fetchSpy.mock.calls[0]?.[0]).toBe("/api/organizations/blog/harker");
    expect(bodyText()).toContain("Sign in with an account that can publish for this organization.");
  });
});
