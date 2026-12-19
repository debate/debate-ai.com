/**
 * @fileoverview `/api/feedback` and `/api/admin/feedback` against a real
 * in-memory SQLite database: anyone can send feedback, once an hour per
 * address, account or email, and only admins read or delete it. Guests must
 * send an email; signed-in callers get the account address stored instead.
 */

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";

const db = drizzle(createClient({ url: ":memory:" }), { schema });
let signedInAs: { id: string; name: string; email: string } | null = null;
let isAdmin = false;
const recordingBucket = vi.hoisted(() => {
  const objects = new Map<string, { body: ArrayBuffer; contentType: string }>();
  return {
    objects,
    put: vi.fn(async (key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }) => {
      objects.set(key, { body: value, contentType: options?.httpMetadata?.contentType || "video/webm" });
    }),
    get: vi.fn(async (key: string) => {
      const object = objects.get(key);
      if (!object) return null;
      return {
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(object.body));
            controller.close();
          },
        }),
        size: object.body.byteLength,
        httpMetadata: { contentType: object.contentType },
      };
    }),
    delete: vi.fn(async (key: string) => {
      objects.delete(key);
    }),
    list: vi.fn(async () => ({ objects: [], truncated: false })),
  };
});

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({
  getSession: async () =>
    signedInAs
      ? {
          session: { id: "s1", userId: signedInAs.id, expiresAt: new Date() },
          user: signedInAs,
        }
      : null,
  getUserId: async () => signedInAs?.id ?? null,
}));
vi.mock("@/lib/auth/admin", () => ({ getAdminAccess: async () => ({ isAdmin, email: null }) }));
vi.mock("@/lib/round-recordings/storage", () => ({
  getRoundRecordingsBucket: () => recordingBucket,
}));

const route = await import("@/app/api/feedback/route");
const admin = await import("@/app/api/admin/feedback/route");
const adminRecording = await import("@/app/api/admin/feedback/recording/route");
const { feedbackWaitSeconds, ensureFeedbackTable } = await import("@/lib/feedback/store");

const send = (body: unknown, ip = "203.0.113.1") =>
  route.POST(
    new Request("https://debate-ai.com/api/feedback", {
      method: "POST",
      headers: { "cf-connecting-ip": ip, "user-agent": "vitest" },
      body: JSON.stringify(body),
    }),
  );

const sendMultipart = (fields: Record<string, string>, file?: File, ip = "203.0.113.1") => {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  if (file) form.set("recording", file);
  return route.POST(
    new Request("https://debate-ai.com/api/feedback", {
      method: "POST",
      headers: { "cf-connecting-ip": ip, "user-agent": "vitest" },
      body: form,
    }),
  );
};

describe("/api/feedback", () => {
  beforeEach(async () => {
    signedInAs = null;
    isAdmin = false;
    recordingBucket.objects.clear();
    recordingBucket.put.mockClear();
    recordingBucket.get.mockClear();
    recordingBucket.delete.mockClear();
    // The admin list joins the account name from `user`.
    await db.run(sql`CREATE TABLE IF NOT EXISTS "user" ("id" text PRIMARY KEY NOT NULL, "name" text NOT NULL)`);
    await db.run(sql`INSERT OR IGNORE INTO "user" (id, name) VALUES ('u1', 'Sam')`);
    await ensureFeedbackTable(db as never);
    await db.run(sql`DELETE FROM site_feedback`);
  });

  it("stores feedback of any length from a signed-out visitor", async () => {
    const long = "word ".repeat(20_000).trim();
    const res = await send({
      email: " Alex@Example.com ",
      message: long,
      type: "customer_support",
      page: "/settings",
    });
    expect(res.status).toBe(200);

    isAdmin = true;
    const { feedback } = await (await admin.GET()).json();
    expect(feedback).toHaveLength(1);
    expect(feedback[0]).toMatchObject({
      email: "alex@example.com",
      message: long,
      type: "customer_support",
      page: "/settings",
      userId: null,
    });
  });

  it("defaults a missing type to feedback and rejects an unknown one", async () => {
    expect((await send({ email: "a@b.co", message: "no type" })).status).toBe(200);
    expect((await send({ email: "c@d.co", message: "bad", type: "other" }, "198.51.100.50")).status).toBe(400);
    isAdmin = true;
    const { feedback } = await (await admin.GET()).json();
    expect(feedback[0]).toMatchObject({ email: "a@b.co", type: "feedback" });
  });

  it("rejects a bad email, a guest with no email, or an empty message", async () => {
    expect((await send({ email: "nope", message: "hi" })).status).toBe(400);
    expect((await send({ message: "hi" })).status).toBe(400);
    expect((await send({ email: "a@b.co", message: "   " })).status).toBe(400);
    expect((await send(null)).status).toBe(400);
  });

  it("stores the account email for a signed-in caller and ignores a body email", async () => {
    signedInAs = { id: "u1", name: "Sam", email: "Sam@Example.com" };
    expect((await send({ message: "from account" })).status).toBe(200);
    expect((await send({ email: "spoof@evil.example", message: "ignored" }, "198.51.100.8")).status).toBe(429);

    isAdmin = true;
    const { feedback } = await (await admin.GET()).json();
    expect(feedback).toHaveLength(1);
    expect(feedback[0]).toMatchObject({
      email: "sam@example.com",
      message: "from account",
      userId: "u1",
      userName: "Sam",
    });
  });

  it("allows one submission an hour per address, email or account", async () => {
    expect((await send({ email: "a@b.co", message: "first" })).status).toBe(200);

    // Same address, different email.
    const again = await send({ email: "other@b.co", message: "second" });
    expect(again.status).toBe(429);
    expect(Number(again.headers.get("retry-after"))).toBeGreaterThan(3500);
    expect((await again.json()).error).toMatch(/in 1 hour/);

    // Same email, different address.
    expect((await send({ email: "a@b.co", message: "third" }, "198.51.100.7")).status).toBe(429);

    // Same account, different address and email in the body (body email ignored).
    signedInAs = { id: "u1", name: "Sam", email: "c@d.co" };
    expect((await send({ message: "x" }, "198.51.100.8")).status).toBe(200);
    expect((await send({ email: "e@f.co", message: "y" }, "198.51.100.9")).status).toBe(429);
    isAdmin = true;
    const { feedback } = await (await admin.GET()).json();
    expect(feedback[0]).toMatchObject({ email: "c@d.co", userId: "u1", userName: "Sam" });

    // Someone else entirely is unaffected.
    signedInAs = null;
    expect((await send({ email: "g@h.co", message: "z" }, "198.51.100.10")).status).toBe(200);
  });

  it("opens up again once the hour has passed", async () => {
    const sender = { ipHash: "h", userId: null, userAgent: null };
    const now = 1_800_000_000;
    await db.run(sql`INSERT INTO site_feedback (email, message, ip_hash, created_at) VALUES ('a@b.co', 'm', 'h', ${now})`);
    expect(await feedbackWaitSeconds(db as never, "x@y.co", sender, now + 60)).toBe(3540);
    expect(await feedbackWaitSeconds(db as never, "x@y.co", sender, now + 3600)).toBe(0);
  });

  it("lets only admins read and delete feedback", async () => {
    await send({ email: "a@b.co", message: "hello" });
    expect((await admin.GET()).status).toBe(403);

    isAdmin = true;
    const { feedback } = await (await admin.GET()).json();
    const del = (id: string) => admin.DELETE(new Request(`https://debate-ai.com/api/admin/feedback?id=${id}`, { method: "DELETE" }));
    expect((await del("abc")).status).toBe(400);
    expect((await del(String(feedback[0].id))).status).toBe(200);
    expect((await (await admin.GET()).json()).feedback).toEqual([]);
  });

  it("stores a multipart screen recording under site-feedback/ and lets admins download it", async () => {
    const file = new File([new Uint8Array([1, 2, 3, 4])], "clip.webm", { type: "video/webm" });
    const res = await sendMultipart(
      { email: "rec@example.com", message: "see the recording", type: "tech_error", page: "/settings" },
      file,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, recordingStored: true });
    expect(recordingBucket.put).toHaveBeenCalled();

    isAdmin = true;
    const { feedback } = await (await admin.GET()).json();
    expect(feedback).toHaveLength(1);
    expect(feedback[0].recordingKey).toMatch(/^site-feedback\/.+\.webm$/);
    expect(feedback[0].type).toBe("tech_error");

    const download = await adminRecording.GET(
      new Request(`https://debate-ai.com/api/admin/feedback/recording?id=${feedback[0].id}`),
    );
    expect(download.status).toBe(200);
    expect(download.headers.get("content-type")).toBe("video/webm");
    expect(Buffer.from(await download.arrayBuffer())).toEqual(Buffer.from([1, 2, 3, 4]));

    expect(
      (
        await admin.DELETE(
          new Request(`https://debate-ai.com/api/admin/feedback?id=${feedback[0].id}`, { method: "DELETE" }),
        )
      ).status,
    ).toBe(200);
    expect(recordingBucket.delete).toHaveBeenCalledWith(feedback[0].recordingKey);
  });

  it("rejects an oversized or non-video recording", async () => {
    const huge = new File([new Uint8Array(26 * 1024 * 1024)], "huge.webm", { type: "video/webm" });
    expect(
      (await sendMultipart({ email: "a@b.co", message: "too big" }, huge, "198.51.100.40")).status,
    ).toBe(413);
    const audio = new File([new Uint8Array([1])], "a.webm", { type: "audio/webm" });
    expect(
      (await sendMultipart({ email: "a@b.co", message: "wrong type" }, audio, "198.51.100.41")).status,
    ).toBe(415);
  });
});
