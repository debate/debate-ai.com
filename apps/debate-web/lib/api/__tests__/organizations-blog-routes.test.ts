/**
 * @fileoverview The organization blog API and pages' data layer against a real
 * SQLite database: who may see a page, who may write, edit, publish, unpublish
 * and delete, the public network feed, rate limiting, and the RSS feed.
 */

import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
let userId: string | null;

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({ getUserId: async () => userId }));

const feedRoute = await import("@/app/api/organizations/blog/feed/route");
const orgRoute = await import("@/app/api/organizations/blog/[slug]/route");
const postsRoute = await import("@/app/api/organizations/blog/[slug]/posts/route");
const postRoute = await import("@/app/api/organizations/blog/[slug]/posts/[postSlug]/route");
const rssRoute = await import("@/app/org/[slug]/rss.xml/route");
const queries = await import("@/lib/organizations/blog-queries");

const BASE = "https://debate-ai.com/api/organizations/blog";
const ctx = (slug: string) => ({ params: Promise.resolve({ slug }) });
const postCtx = (slug: string, postSlug: string) => ({ params: Promise.resolve({ slug, postSlug }) });
const req = (method: string, url: string, body?: unknown) =>
  new NextRequest(url, { method, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) });

const createPost = (slug: string, body: unknown) => postsRoute.POST(req("POST", `${BASE}/${slug}/posts`, body), ctx(slug));
const getPost = (slug: string, postSlug: string) => postRoute.GET(req("GET", `${BASE}/${slug}/posts/${postSlug}`), postCtx(slug, postSlug));
const patchPost = (slug: string, postSlug: string, body: unknown) =>
  postRoute.PATCH(req("PATCH", `${BASE}/${slug}/posts/${postSlug}`, body), postCtx(slug, postSlug));
const deletePost = (slug: string, postSlug: string) => postRoute.DELETE(req("DELETE", `${BASE}/${slug}/posts/${postSlug}`), postCtx(slug, postSlug));
const listPosts = (slug: string, query = "") => postsRoute.GET(req("GET", `${BASE}/${slug}/posts${query}`), ctx(slug));
const putProfile = (slug: string, body: unknown) => orgRoute.PUT(req("PUT", `${BASE}/${slug}`, body), ctx(slug));

async function profile(organizationId: string, values: Partial<typeof schema.organizationProfiles.$inferInsert> = {}) {
  await db.insert(schema.organizationProfiles).values({ organizationId, description: "We debate.", isPublic: true, ...values });
}

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  db = drizzle(await freshSchemaClient(), { schema });
  const now = new Date();
  await db.insert(schema.user).values(
    ["owner", "admin", "mem", "stranger"].map((id) => ({ id, name: `${id} name`, email: `${id}@example.com`, createdAt: now, updatedAt: now })),
  );
  await db.insert(schema.organization).values([
    { id: "org1", name: "Lincoln High", slug: "lincoln", logo: "https://img.example/lincoln.png", createdAt: now },
    { id: "org2", name: "Private Club", slug: "private-club", createdAt: now },
  ]);
  await db.insert(schema.member).values([
    { id: "m1", organizationId: "org1", userId: "owner", role: "owner", createdAt: now },
    { id: "m2", organizationId: "org1", userId: "admin", role: "admin", createdAt: now },
    { id: "m3", organizationId: "org1", userId: "mem", role: "member", createdAt: now },
    { id: "m4", organizationId: "org2", userId: "owner", role: "owner", createdAt: now },
  ]);
  await profile("org1");
  userId = "owner";
});

describe("GET /api/organizations/blog/[slug]", () => {
  it("shows a public page to a signed-out reader with the member count and no rights", async () => {
    userId = null;
    const res = await orgRoute.GET(req("GET", `${BASE}/lincoln`), ctx("lincoln"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.organization).toMatchObject({ name: "Lincoln High", slug: "lincoln", description: "We debate.", memberCount: 3, isPublic: true });
    expect(body.viewer).toEqual({ signedIn: false, role: null, canPublish: false, canManage: false });
  });

  it("answers 404 for a missing organization and for one that never made its page public", async () => {
    userId = "stranger";
    expect((await orgRoute.GET(req("GET", `${BASE}/nope`), ctx("nope"))).status).toBe(404);
    // org2 has no profile row: private by default.
    expect((await orgRoute.GET(req("GET", `${BASE}/private-club`), ctx("private-club"))).status).toBe(404);
    userId = null;
    expect((await orgRoute.GET(req("GET", `${BASE}/private-club`), ctx("private-club"))).status).toBe(404);
  });

  it("shows a private page to its members", async () => {
    userId = "owner";
    const res = await orgRoute.GET(req("GET", `${BASE}/private-club`), ctx("private-club"));
    expect(res.status).toBe(200);
    expect((await res.json()).viewer).toMatchObject({ role: "owner", canPublish: true, canManage: true });
  });
});

describe("PUT /api/organizations/blog/[slug]", () => {
  it("needs a session, JSON and the owner or admin role", async () => {
    userId = null;
    expect((await putProfile("lincoln", { description: "x" })).status).toBe(401);
    userId = "owner";
    expect((await putProfile("lincoln", "{nope")).status).toBe(400);
    userId = "mem";
    expect((await putProfile("lincoln", { description: "x" })).status).toBe(403);
    userId = "stranger";
    expect((await putProfile("lincoln", { description: "x" })).status).toBe(403);
    expect((await putProfile("nope", { description: "x" })).status).toBe(404);
  });

  it("saves the About section, creating the profile on first save and keeping omitted fields", async () => {
    userId = "owner";
    const first = await putProfile("private-club", { description: "Secret", location: "Austin, TX", links: [{ label: "Site", url: "https://club.example" }], isPublic: true });
    expect(first.status).toBe(200);
    expect((await first.json()).organization).toMatchObject({ description: "Secret", location: "Austin, TX", isPublic: true, hasProfile: true });

    userId = "admin";
    const second = await putProfile("lincoln", { website: "https://lincoln.example", logo: "https://img.example/new.png", membersCanPublish: true });
    const { organization } = await second.json();
    expect(organization).toMatchObject({ description: "We debate.", website: "https://lincoln.example/", logo: "https://img.example/new.png", membersCanPublish: true });
  });

  it("rejects bad fields", async () => {
    userId = "owner";
    expect((await putProfile("lincoln", { website: "javascript:alert(1)" })).status).toBe(400);
    expect((await putProfile("lincoln", { description: "x".repeat(1001) })).status).toBe(400);
    expect((await putProfile("lincoln", { isPublic: "yes" })).status).toBe(400);
    expect((await putProfile("lincoln", { links: [{ url: "ftp://x" }] })).status).toBe(400);
  });

  it("lets an owner take the page private again", async () => {
    userId = "owner";
    await putProfile("lincoln", { isPublic: false });
    userId = "stranger";
    expect((await orgRoute.GET(req("GET", `${BASE}/lincoln`), ctx("lincoln"))).status).toBe(404);
  });
});

describe("POST /api/organizations/blog/[slug]/posts", () => {
  it("needs a session and valid JSON", async () => {
    userId = null;
    expect((await createPost("lincoln", { title: "A", body: "b" })).status).toBe(401);
    userId = "owner";
    expect((await createPost("lincoln", "{nope")).status).toBe(400);
  });

  it("is forbidden to non-members and to members unless the organization lets them publish", async () => {
    userId = "stranger";
    expect((await createPost("lincoln", { title: "A", body: "b" })).status).toBe(403);
    expect((await createPost("private-club", { title: "A", body: "b" })).status).toBe(404);
    userId = "mem";
    const denied = await createPost("lincoln", { title: "A", body: "b" });
    expect(denied.status).toBe(403);
    await db.update(schema.organizationProfiles).set({ membersCanPublish: true }).where(eq(schema.organizationProfiles.organizationId, "org1"));
    expect((await createPost("lincoln", { title: "Member post", body: "b" })).status).toBe(201);
  });

  it("creates a draft by default with a slug from the title and an excerpt", async () => {
    const res = await createPost("lincoln", { title: "Nationals Recap!", body: "# We won\n\nBig **news** today." });
    expect(res.status).toBe(201);
    const { post } = await res.json();
    expect(post).toMatchObject({
      slug: "nationals-recap",
      title: "Nationals Recap!",
      status: "draft",
      publishedAt: null,
      excerpt: "We won Big news today.",
      coverImage: null,
      author: { id: "owner", name: "owner name" },
    });
  });

  it("publishes immediately when asked, stamping the date", async () => {
    const { post } = await (await createPost("lincoln", { title: "Out now", body: "b", status: "published", coverImage: "https://img.example/c.jpg" })).json();
    expect(post.status).toBe("published");
    expect(post.publishedAt).toBeGreaterThan(0);
    expect(post.coverImage).toBe("https://img.example/c.jpg");
  });

  it("suffixes a derived slug that is taken and rejects an explicit one", async () => {
    await createPost("lincoln", { title: "Same", body: "b" });
    const second = await (await createPost("lincoln", { title: "Same", body: "b" })).json();
    expect(second.post.slug).toBe("same-2");
    const third = await (await createPost("lincoln", { title: "Same", body: "b" })).json();
    expect(third.post.slug).toBe("same-3");
    const clash = await createPost("lincoln", { title: "Other", body: "b", slug: "same" });
    expect(clash.status).toBe(409);
    const custom = await createPost("lincoln", { title: "Other", body: "b", slug: "my-slug" });
    expect((await custom.json()).post.slug).toBe("my-slug");
  });

  it("keeps slugs per organization", async () => {
    await createPost("lincoln", { title: "Hello", body: "b" });
    expect((await (await createPost("private-club", { title: "Hello", body: "b" })).json()).post.slug).toBe("hello");
  });

  it("validates the fields", async () => {
    expect((await createPost("lincoln", { body: "b" })).status).toBe(400);
    expect((await createPost("lincoln", { title: "T" })).status).toBe(400);
    expect((await createPost("lincoln", { title: "T", body: "b", slug: "Bad Slug" })).status).toBe(400);
    expect((await createPost("lincoln", { title: "T", body: "b", coverImage: "javascript:1" })).status).toBe(400);
    expect((await createPost("lincoln", { title: "T", body: "b", status: "weird" })).status).toBe(400);
  });

  it("rate limits creation per person with Retry-After", async () => {
    for (let i = 0; i < 10; i++) expect((await createPost("lincoln", { title: `Post ${i}`, body: "b" })).status).toBe(201);
    const limited = await createPost("lincoln", { title: "One too many", body: "b" });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
    userId = "admin";
    expect((await createPost("lincoln", { title: "Someone else", body: "b" })).status).toBe(201);
  });
});

describe("GET posts", () => {
  beforeEach(async () => {
    await createPost("lincoln", { title: "Public one", body: "b", status: "published" });
    await createPost("lincoln", { title: "Owner draft", body: "b" });
    userId = "admin";
    await createPost("lincoln", { title: "Admin draft", body: "b" });
    userId = "owner";
  });

  it("lists only published posts to the public", async () => {
    userId = null;
    const body = await (await listPosts("lincoln")).json();
    expect(body.posts.map((p: { title: string }) => p.title)).toEqual(["Public one"]);
    expect(body.total).toBe(1);
    expect((await listPosts("lincoln", "?status=all")).status).toBe(403);
    userId = "stranger";
    expect((await listPosts("lincoln", "?status=all")).status).toBe(403);
  });

  it("shows an owner every draft and a publishing member only their own", async () => {
    userId = "owner";
    const all = await (await listPosts("lincoln", "?status=all")).json();
    expect(all.posts.map((p: { title: string }) => p.title).sort()).toEqual(["Admin draft", "Owner draft", "Public one"]);

    await db.update(schema.organizationProfiles).set({ membersCanPublish: true }).where(eq(schema.organizationProfiles.organizationId, "org1"));
    userId = "mem";
    await createPost("lincoln", { title: "Mem draft", body: "b" });
    const mine = await (await listPosts("lincoln", "?status=all")).json();
    expect(mine.posts.map((p: { title: string }) => p.title)).toEqual(["Mem draft"]);
  });

  it("paginates", async () => {
    userId = null;
    for (let i = 0; i < 3; i++) {
      userId = "owner";
      await createPost("lincoln", { title: `Extra ${i}`, body: "b", status: "published" });
    }
    userId = null;
    const page1 = await (await listPosts("lincoln", "?limit=2")).json();
    const page2 = await (await listPosts("lincoln", "?limit=2&page=2")).json();
    expect(page1.posts).toHaveLength(2);
    expect(page2.posts).toHaveLength(2);
    expect(page1.total).toBe(4);
    expect(new Set([...page1.posts, ...page2.posts].map((p: { id: string }) => p.id)).size).toBe(4);
  });

  it("404s for a non-public organization's posts to outsiders", async () => {
    userId = "stranger";
    expect((await listPosts("private-club")).status).toBe(404);
  });
});

describe("single post", () => {
  beforeEach(async () => {
    await createPost("lincoln", { title: "Draft piece", body: "Hello **world**", slug: "draft-piece" });
    await createPost("lincoln", { title: "Live piece", body: "Live", slug: "live-piece", status: "published" });
  });

  it("hides a draft from everyone who cannot modify it, shows a published post to anyone", async () => {
    userId = null;
    expect((await getPost("lincoln", "draft-piece")).status).toBe(404);
    expect((await getPost("lincoln", "live-piece")).status).toBe(200);
    userId = "mem";
    expect((await getPost("lincoln", "draft-piece")).status).toBe(404);
    userId = "admin";
    const res = await getPost("lincoln", "draft-piece");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ canEdit: true, post: { body: "Hello **world**", status: "draft" } });
    expect((await getPost("lincoln", "missing")).status).toBe(404);
  });

  it("edits fields, and an edit of a published post keeps its date", async () => {
    const before = (await (await getPost("lincoln", "live-piece")).json()).post;
    const res = await patchPost("lincoln", "live-piece", { title: "Live piece, updated", body: "Changed text" });
    const { post } = await res.json();
    expect(post).toMatchObject({ title: "Live piece, updated", excerpt: "Changed text", status: "published", publishedAt: before.publishedAt });
  });

  it("publishes a draft and unpublishes it again", async () => {
    const published = (await (await patchPost("lincoln", "draft-piece", { status: "published" })).json()).post;
    expect(published.status).toBe("published");
    expect(published.publishedAt).toBeGreaterThan(0);
    userId = null;
    expect((await getPost("lincoln", "draft-piece")).status).toBe(200);
    userId = "owner";
    const back = (await (await patchPost("lincoln", "draft-piece", { status: "draft" })).json()).post;
    expect(back).toMatchObject({ status: "draft", publishedAt: null });
    userId = null;
    expect((await getPost("lincoln", "draft-piece")).status).toBe(404);
  });

  it("renames a slug unless another post has it", async () => {
    expect((await patchPost("lincoln", "draft-piece", { slug: "live-piece" })).status).toBe(409);
    const renamed = await patchPost("lincoln", "draft-piece", { slug: "renamed" });
    expect((await renamed.json()).post.slug).toBe("renamed");
    expect((await getPost("lincoln", "renamed")).status).toBe(200);
    expect((await patchPost("lincoln", "renamed", { slug: "renamed" })).status).toBe(200);
  });

  it("validates the patch and clears a cover image with null", async () => {
    expect((await patchPost("lincoln", "live-piece", { title: "" })).status).toBe(400);
    expect((await patchPost("lincoln", "live-piece", { status: "x" })).status).toBe(400);
    expect((await patchPost("lincoln", "live-piece", "{nope")).status).toBe(400);
    await patchPost("lincoln", "live-piece", { coverImage: "https://img.example/a.png" });
    const cleared = (await (await patchPost("lincoln", "live-piece", { coverImage: null })).json()).post;
    expect(cleared.coverImage).toBeNull();
  });

  it("lets only the right people change or delete", async () => {
    userId = null;
    expect((await patchPost("lincoln", "live-piece", { title: "x" })).status).toBe(401);
    expect((await deletePost("lincoln", "live-piece")).status).toBe(401);
    userId = "stranger";
    expect((await patchPost("lincoln", "live-piece", { title: "x" })).status).toBe(403);
    userId = "mem";
    expect((await patchPost("lincoln", "live-piece", { title: "x" })).status).toBe(403);
    expect((await deletePost("lincoln", "live-piece")).status).toBe(403);
  });

  it("lets a publishing member change only their own posts", async () => {
    await db.update(schema.organizationProfiles).set({ membersCanPublish: true }).where(eq(schema.organizationProfiles.organizationId, "org1"));
    userId = "mem";
    await createPost("lincoln", { title: "Mine", body: "b", slug: "mine" });
    expect((await patchPost("lincoln", "mine", { status: "published" })).status).toBe(200);
    expect((await patchPost("lincoln", "live-piece", { title: "hijack" })).status).toBe(403);
    expect((await deletePost("lincoln", "live-piece")).status).toBe(403);
    expect((await deletePost("lincoln", "mine")).status).toBe(200);
    userId = "admin";
    expect((await deletePost("lincoln", "live-piece")).status).toBe(200);
    expect((await getPost("lincoln", "live-piece")).status).toBe(404);
  });

  it("stops a member who lost publishing rights", async () => {
    await db.update(schema.organizationProfiles).set({ membersCanPublish: true }).where(eq(schema.organizationProfiles.organizationId, "org1"));
    userId = "mem";
    await createPost("lincoln", { title: "Mine", body: "b", slug: "mine" });
    await db.update(schema.organizationProfiles).set({ membersCanPublish: false }).where(eq(schema.organizationProfiles.organizationId, "org1"));
    expect((await patchPost("lincoln", "mine", { title: "again" })).status).toBe(403);
    expect((await createPost("lincoln", { title: "New", body: "b" })).status).toBe(403);
  });

  it("rate limits edits", async () => {
    const now = new Date();
    await db.insert(schema.organizationPosts).values(
      Array.from({ length: 60 }, (_, i) => ({
        id: `bulk-${i}`,
        organizationId: "org1",
        authorId: "owner",
        slug: `bulk-${i}`,
        title: `Bulk ${i}`,
        body: "b",
        createdAt: new Date(now.getTime() - 90_000_000),
        updatedAt: new Date(now.getTime() - i * 1000),
      })),
    );
    const res = await patchPost("lincoln", "live-piece", { title: "Too fast" });
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("cascades posts away with their organization", async () => {
    await db.delete(schema.organization).where(eq(schema.organization.id, "org1"));
    expect(await db.select().from(schema.organizationPosts)).toEqual([]);
    expect(await db.select().from(schema.organizationProfiles)).toEqual([]);
  });
});

describe("GET /api/organizations/blog/feed", () => {
  it("lists published posts of public organizations only, newest first, with organization info", async () => {
    userId = "owner";
    await createPost("lincoln", { title: "Older", body: "b", status: "published" });
    await createPost("lincoln", { title: "A draft", body: "b" });
    await createPost("private-club", { title: "Hidden", body: "b", status: "published" });
    await db.update(schema.organizationPosts).set({ publishedAt: new Date(1_700_000_000_000) }).where(eq(schema.organizationPosts.title, "Older"));
    await createPost("lincoln", { title: "Newer", body: "b", status: "published" });

    userId = null;
    const res = await feedRoute.GET(req("GET", `${BASE}/feed?limit=5`));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("public");
    const { posts } = await res.json();
    expect(posts.map((p: { title: string }) => p.title)).toEqual(["Newer", "Older"]);
    expect(posts[0].organization).toEqual({ name: "Lincoln High", slug: "lincoln", logo: "https://img.example/lincoln.png" });
    expect(posts[0].author.name).toBe("owner name");
  });

  it("clamps the limit", async () => {
    userId = "owner";
    for (let i = 0; i < 3; i++) await createPost("lincoln", { title: `P${i}`, body: "b", status: "published" });
    expect((await (await feedRoute.GET(req("GET", `${BASE}/feed?limit=2`))).json()).posts).toHaveLength(2);
    expect((await (await feedRoute.GET(req("GET", `${BASE}/feed?limit=abc`))).json()).posts).toHaveLength(3);
  });
});

describe("GET /org/[slug]/rss.xml", () => {
  it("serves published posts as RSS for a public organization", async () => {
    await createPost("lincoln", { title: "Feed & Me", body: "Body text", status: "published", slug: "feed-me" });
    await createPost("lincoln", { title: "Secret draft", body: "b" });
    const res = await rssRoute.GET(new Request("https://debate-ai.com/org/lincoln/rss.xml"), ctx("lincoln"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("application/rss+xml");
    const xml = await res.text();
    expect(xml).toContain("<title>Lincoln High</title>");
    expect(xml).toContain("<title>Feed &amp; Me</title>");
    expect(xml).toContain("/org/lincoln/posts/feed-me");
    expect(xml).not.toContain("Secret draft");
  });

  it("404s for a members-only or unknown organization, even to a signed-in member", async () => {
    userId = "owner";
    expect((await rssRoute.GET(new Request("https://x/org/private-club/rss.xml"), ctx("private-club"))).status).toBe(404);
    expect((await rssRoute.GET(new Request("https://x/org/nope/rss.xml"), ctx("nope"))).status).toBe(404);
  });
});

describe("sitemap entries", () => {
  it("lists public organization pages and published posts only", async () => {
    await createPost("lincoln", { title: "Live", body: "b", status: "published", slug: "live" });
    await createPost("lincoln", { title: "Draft", body: "b", slug: "draft" });
    await createPost("private-club", { title: "Hidden", body: "b", status: "published" });
    const entries = await queries.listOrganizationSitemapEntries(db);
    expect(entries.map((e) => e.path)).toEqual(["/org/lincoln", "/org/lincoln/posts/live"]);
    expect(entries[0].lastModified).toBeInstanceOf(Date);
  });
});
