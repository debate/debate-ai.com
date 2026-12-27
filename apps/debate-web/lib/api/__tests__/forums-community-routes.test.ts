/**
 * @fileoverview The Discord-style forum routes against a real SQLite database:
 * staff-only channels, rate limits, pins and locks, author edits and
 * moderator actions, replies (threaded, edited, deleted), emoji reactions,
 * reports and the moderators' queue, unread tracking, search, the
 * unanswered sort, and @mention notifications.
 */

import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { formatMention } from "@debate-ai/comments/forums/text";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = null;
const moderators = new Set<string>();

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({
  getUserId: async () => signedInAs,
  getUserIdOrUnavailable: async () => signedInAs,
}));
vi.mock("@/lib/auth/admin", () => ({
  getAdminEmails: () => ["mod@example.com"],
  getStaffAccess: async () => ({
    canEditContent: signedInAs !== null && moderators.has(signedInAs),
    email: signedInAs ? `${signedInAs}@example.com` : null,
  }),
}));

const feed = await import("@/app/api/forums/route");
const threadRoute = await import("@/app/api/forums/[threadId]/route");
const repliesRoute = await import("@/app/api/forums/[threadId]/replies/route");
const replyRoute = await import("@/app/api/forums/[threadId]/replies/[replyId]/route");
const readRoute = await import("@/app/api/forums/[threadId]/read/route");
const channelReadRoute = await import("@/app/api/forums/read/route");
const reactionsRoute = await import("@/app/api/forums/reactions/route");
const reportsRoute = await import("@/app/api/forums/reports/route");
const commentsRoute = await import("@/app/api/comments/route");

const base = "https://debate-ai.com/api/forums";
const json = (body: unknown) => ({ method: "POST", body: JSON.stringify(body) });
const as = (id: string | null) => {
  signedInAs = id;
};

const open = async (body: Record<string, unknown>) => feed.POST(new NextRequest(base, json(body)));
const openOk = async (body: Record<string, unknown>) => {
  const res = await open(body);
  expect(res.status).toBe(201);
  return res.json();
};
const list = async (query = "") => (await feed.GET(new NextRequest(`${base}?${query}`))).json();
const tctx = (threadId: string) => ({ params: Promise.resolve({ threadId }) });
const rctx = (threadId: string, replyId: string) => ({ params: Promise.resolve({ threadId, replyId }) });
const getThread = (id: string) => threadRoute.GET(new NextRequest(`${base}/${id}`), tctx(id));
const patchThread = (id: string, body: unknown) =>
  threadRoute.PATCH(new NextRequest(`${base}/${id}`, { method: "PATCH", body: JSON.stringify(body) }), tctx(id));
const deleteThread = (id: string) => threadRoute.DELETE(new NextRequest(`${base}/${id}`, { method: "DELETE" }), tctx(id));
const listReplies = async (id: string) => repliesRoute.GET(new NextRequest(`${base}/${id}/replies`), tctx(id));
const reply = (id: string, body: Record<string, unknown>) =>
  repliesRoute.POST(new NextRequest(`${base}/${id}/replies`, json(body)), tctx(id));
const editReply = (id: string, replyId: string, body: unknown) =>
  replyRoute.PATCH(
    new NextRequest(`${base}/${id}/replies/${replyId}`, { method: "PATCH", body: JSON.stringify(body) }),
    rctx(id, replyId),
  );
const deleteReply = (id: string, replyId: string) =>
  replyRoute.DELETE(new NextRequest(`${base}/${id}/replies/${replyId}`, { method: "DELETE" }), rctx(id, replyId));
const react = (body: Record<string, unknown>) => reactionsRoute.POST(new NextRequest(`${base}/reactions`, json(body)));
const report = (body: Record<string, unknown>) => reportsRoute.POST(new NextRequest(`${base}/reports`, json(body)));

describe("Discord-style forum routes", () => {
  beforeEach(async () => {
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db
      .insert(schema.user)
      .values(["alex", "sam", "mod"].map((id) => ({ id, name: id.toUpperCase(), email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    signedInAs = null;
    moderators.clear();
    moderators.add("mod");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("keeps staff-only channels to moderators and tells the viewer they moderate", async () => {
    as("alex");
    expect((await open({ title: "Big news", body: "x", category: "announcements" })).status).toBe(403);
    as("mod");
    const created = await openOk({ title: "Big news", body: "x", category: "announcements" });
    expect(created.viewer).toMatchObject({ id: "mod", canModerate: true });
    as("alex");
    expect((await list()).viewer).toMatchObject({ canModerate: false });
  });

  it("rate limits members opening threads, but not moderators", async () => {
    as("alex");
    for (let i = 0; i < 5; i++) await openOk({ title: `t${i}`, body: "b" });
    const limited = await open({ title: "one more", body: "b" });
    expect(limited.status).toBe(429);
    expect((await limited.json()).error).toMatch(/breather/);
    as("mod");
    for (let i = 0; i < 6; i++) await openOk({ title: `m${i}`, body: "b" });
  });

  it("lists pinned threads once, above the feed, and only moderators pin", async () => {
    as("alex");
    const a = await openOk({ title: "A", body: "b", category: "policy" });
    await openOk({ title: "B", body: "b", category: "policy" });
    expect((await patchThread(a.id, { pinned: true })).status).toBe(403);

    as("mod");
    const pinned = await (await patchThread(a.id, { pinned: true })).json();
    expect(pinned.pinned).toBe(true);

    const page = await list("category=policy");
    expect(page.pinned.map((t: { title: string }) => t.title)).toEqual(["A"]);
    expect(page.threads.map((t: { title: string }) => t.title)).toEqual(["B"]);
    // A search shows whatever matches, pinned or not, with no separate list.
    const searched = await list("q=A");
    expect(searched.pinned).toBeUndefined();
    expect(searched.threads.map((t: { title: string }) => t.title)).toContain("A");
  });

  it("locks a thread against member replies on both reply routes", async () => {
    as("alex");
    const t = await openOk({ title: "Lockable", body: "b" });
    as("mod");
    expect((await (await patchThread(t.id, { locked: true })).json()).locked).toBe(true);

    as("sam");
    expect((await reply(t.id, { body: "hi" })).status).toBe(403);
    const viaComments = await commentsRoute.POST(
      new NextRequest("https://debate-ai.com/api/comments", json({ resourceType: "thread", resourceId: t.id, body: "hi" })),
    );
    expect(viaComments.status).toBe(403);
    expect((await (await listReplies(t.id)).json()).locked).toBe(true);

    as("mod");
    expect((await reply(t.id, { body: "Closing this out." })).status).toBe(201);
  });

  it("lets the author edit and delete, moderators move and delete, and nobody else", async () => {
    as("alex");
    const t = await openOk({ title: "Draft", body: "first", category: "general" });
    as("sam");
    expect((await patchThread(t.id, { title: "Hijack" })).status).toBe(403);
    expect((await patchThread(t.id, { category: "policy" })).status).toBe(403);
    expect((await deleteThread(t.id)).status).toBe(403);

    as("alex");
    const edited = await (await patchThread(t.id, { title: "Final", body: "**second**" })).json();
    expect(edited).toMatchObject({ title: "Final", body: "**second**", excerpt: "second" });
    expect(edited.editedAt).toEqual(expect.any(Number));
    expect((await patchThread(t.id, { category: "announcements" })).status).toBe(403);

    as("mod");
    expect((await (await patchThread(t.id, { category: "policy" })).json()).category).toBe("policy");
    expect((await patchThread(t.id, { title: "Mod rewrite" })).status).toBe(403);
    expect((await deleteThread(t.id)).status).toBe(200);
    expect((await getThread(t.id)).status).toBe(404);
  });

  it("posts threaded replies, edits your own, and lets authors and moderators delete", async () => {
    as("alex");
    const t = await openOk({ title: "Replies", body: "b" });
    as("sam");
    const first = await (await reply(t.id, { body: "first" })).json();
    as("alex");
    const answer = await (await reply(t.id, { body: "answer", parentId: first.id })).json();
    expect(answer.parentId).toBe(first.id);

    const listed = await (await listReplies(t.id)).json();
    expect(listed.replies.map((r: { body: string }) => r.body)).toEqual(["first", "answer"]);

    as("alex");
    expect((await editReply(t.id, first.id, { body: "nope" })).status).toBe(403);
    as("sam");
    const edited = await (await editReply(t.id, first.id, { body: "first, edited" })).json();
    expect(edited).toMatchObject({ body: "first, edited", editedAt: expect.any(Number) });

    as("mod");
    expect((await deleteReply(t.id, answer.id)).status).toBe(200);
    as("sam");
    expect((await deleteReply(t.id, first.id)).status).toBe(200);
    const after = await (await listReplies(t.id)).json();
    expect(after.replies.every((r: { deletedAt: number | null; body: string }) => r.deletedAt && r.body === "")).toBe(true);
    expect((await list()).threads[0].replyCount).toBe(0);
  });

  it("toggles palette reactions on threads and replies", async () => {
    as("alex");
    const t = await openOk({ title: "React", body: "b" });
    const r = await (await reply(t.id, { body: "reply" })).json();

    as("sam");
    expect((await react({ targetType: "thread", targetId: t.id, emoji: "🙃" })).status).toBe(400);
    const added = await (await react({ targetType: "thread", targetId: t.id, emoji: "🔥" })).json();
    expect(added.reactions).toEqual([{ emoji: "🔥", count: 1, viewerReacted: true }]);
    await react({ targetType: "reply", targetId: r.id, emoji: "👍" });

    as("alex");
    await react({ targetType: "thread", targetId: t.id, emoji: "🔥" });
    const thread = await (await getThread(t.id)).json();
    expect(thread.reactions).toEqual([{ emoji: "🔥", count: 2, viewerReacted: true }]);
    const replies = await (await listReplies(t.id)).json();
    expect(replies.replies[0].reactions).toEqual([{ emoji: "👍", count: 1, viewerReacted: false }]);

    const removed = await (await react({ targetType: "thread", targetId: t.id, emoji: "🔥" })).json();
    expect(removed.reactions).toEqual([{ emoji: "🔥", count: 1, viewerReacted: false }]);
    as(null);
    expect((await react({ targetType: "thread", targetId: t.id, emoji: "🔥" })).status).toBe(401);
  });

  it("files reports once per member, keeps the queue to moderators, and resolves them", async () => {
    as("alex");
    const t = await openOk({ title: "Spammy", body: "buy now at example.com" });
    expect((await report({ targetType: "thread", targetId: t.id, reason: "spam" })).status).toBe(400);

    as("sam");
    expect((await report({ targetType: "thread", targetId: t.id, reason: "nonsense" })).status).toBe(400);
    const filed = await report({ targetType: "thread", targetId: t.id, reason: "spam", details: "ad" });
    expect(filed.status).toBe(201);
    const again = await report({ targetType: "thread", targetId: t.id, reason: "spam" });
    expect(await again.json()).toMatchObject({ duplicate: true });

    expect((await reportsRoute.GET(new NextRequest(`${base}/reports`))).status).toBe(403);

    as("mod");
    const queue = await (await reportsRoute.GET(new NextRequest(`${base}/reports`))).json();
    expect(queue.reports).toHaveLength(1);
    expect(queue.reports[0]).toMatchObject({
      reason: "spam",
      details: "ad",
      threadTitle: "Spammy",
      reporter: { id: "sam" },
      targetAuthor: { id: "alex" },
      excerpt: "buy now at example.com",
    });
    const modNotes = await db.select().from(schema.notifications).where(eq(schema.notifications.userId, "mod"));
    expect(modNotes.map((n) => n.type)).toEqual(["forum_report"]);

    const resolved = await reportsRoute.PATCH(
      new NextRequest(`${base}/reports`, { method: "PATCH", body: JSON.stringify({ id: queue.reports[0].id, status: "resolved" }) }),
    );
    expect(resolved.status).toBe(200);
    expect((await (await reportsRoute.GET(new NextRequest(`${base}/reports`))).json()).reports).toHaveLength(0);
  });

  it("tracks unread threads per member and channel", async () => {
    as("alex");
    const t = await openOk({ title: "Fresh", body: "b", category: "policy" });
    await openOk({ title: "Other", body: "b", category: "tournaments" });
    // The author has read their own thread.
    expect((await list()).threads.every((row: { unread: boolean }) => !row.unread)).toBe(true);

    as("sam");
    const before = await list();
    expect(before.unreadByCategory).toEqual({ policy: 1, tournaments: 1 });
    expect(before.threads.find((row: { id: string }) => row.id === t.id).unread).toBe(true);

    await readRoute.POST(new NextRequest(`${base}/${t.id}/read`, { method: "POST" }), tctx(t.id));
    expect((await list()).unreadByCategory).toEqual({ tournaments: 1 });

    const marked = await (await channelReadRoute.POST(new NextRequest(`${base}/read`, json({})))).json();
    expect(marked.unreadByCategory).toEqual({});

    as(null);
    expect((await list()).unreadByCategory).toEqual({});
  });

  it("searches titles and posts, and lists unanswered threads", async () => {
    as("alex");
    const answered = await openOk({ title: "Condo bad?", body: "Conditionality theory" });
    await openOk({ title: "Spikes", body: "LD tricks 100% legit" });
    as("sam");
    await reply(answered.id, { body: "yes" });

    expect((await list("q=condition")).threads.map((t: { title: string }) => t.title)).toEqual(["Condo bad?"]);
    // `%` is matched literally, not as a wildcard.
    expect((await list("q=100%25")).threads.map((t: { title: string }) => t.title)).toEqual(["Spikes"]);
    expect((await list("sort=unanswered")).threads.map((t: { title: string }) => t.title)).toEqual(["Spikes"]);
  });

  it("notifies mentioned members, the thread author and the replied-to author once each", async () => {
    as("alex");
    const t = await openOk({ title: "Ping", body: `Hey ${formatMention("SAM", "sam")}` });
    as("mod");
    const r = await (await reply(t.id, { body: "mod here" })).json();
    as("sam");
    await reply(t.id, { body: `${formatMention("ALEX", "alex")} and ${formatMention("ghost", "nobody")}`, parentId: r.id });

    const rows = await db.select().from(schema.notifications);
    const summary = rows.map((n) => `${n.userId}:${n.type}`).sort();
    expect(summary).toEqual(["alex:forum_mention", "alex:forum_reply", "mod:forum_reply", "sam:forum_mention"]);
    expect(rows.find((n) => n.userId === "sam")?.link).toBe(`/practice/forums/${t.id}`);
  });
});
