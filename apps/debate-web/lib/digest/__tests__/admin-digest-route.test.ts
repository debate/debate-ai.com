/**
 * @fileoverview `/api/admin/emails/digest`: who may use it, the preview with
 * its last and next send, eligible recipients, the on/off switch (off until an
 * admin turns it on), and that a send reaches only the addresses the admin
 * selected. Rendering and Resend are stubbed, so no mail can leave.
 */
import { drizzle } from "drizzle-orm/libsql";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { UNSUBSCRIBE_URL_PLACEHOLDER } from "@/lib/emails/unsubscribe";
import { DAY_MS } from "../build";
import { resetDigestTables } from "../tables";

let db: ReturnType<typeof drizzle<typeof schema>>;
let admin: { isAdmin: boolean; email: string | null } = { isAdmin: true, email: "admin@example.com" };
const env: Record<string, string | undefined> = {};
const resend = vi.hoisted(() => ({
  keys: [] as string[],
  batches: [] as Array<Array<{ from: string; to: string[]; subject: string; html: string }>>,
  error: null as { message: string } | null,
}));

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db, getCloudflareContext: () => undefined }));
vi.mock("@/lib/auth/admin", () => ({ getAdminAccess: async () => admin }));
vi.mock("@/lib/env", () => ({ getEnv: (key: string) => env[key] }));
vi.mock("@/lib/emails/render", () => ({
  renderEmail: async (
    id: string,
    props: {
      baseUrl?: string;
      periodLabel?: string;
      formats?: Array<{ rounds?: Array<{ title: string; href: string }>; files?: Array<{ title: string; href: string }> }>;
    },
  ) => {
    const items = (props.formats ?? []).flatMap((format) => [...(format.rounds ?? []), ...(format.files ?? [])]);
    return {
      subject: `Subject of ${id} (${props.periodLabel})`,
      html: `<p>${items.map((item) => `${item.title} -> ${props.baseUrl}${item.href}`).join("; ")}</p><a href="${UNSUBSCRIBE_URL_PLACEHOLDER}">Unsubscribe</a>`,
      text: `${id} text`,
    };
  },
}));
vi.mock("resend", () => ({
  Resend: class {
    constructor(key: string) {
      resend.keys.push(key);
    }
    batch = {
      send: async (messages: Array<{ from: string; to: string[]; subject: string; html: string }>) => {
        resend.batches.push(messages);
        if (resend.error) return { data: null, error: resend.error };
        return { data: { data: messages.map((_, index) => ({ id: `m${index}` })), errors: [] }, error: null };
      },
    };
  },
}));

const route = await import("@/app/api/admin/emails/digest/route");

const url = "https://debate-ai.com/api/admin/emails/digest";
const get = () => route.GET(new NextRequest(url));
const patch = (body: unknown) => route.PATCH(new NextRequest(url, { method: "PATCH", body: typeof body === "string" ? body : JSON.stringify(body) }));
const post = (body?: unknown) =>
  route.POST(
    new NextRequest(url, {
      method: "POST",
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

async function addVideo(videoId: string, daysAgo: number) {
  await db.insert(schema.videos).values({
    videoId,
    source: "youtube",
    title: videoId,
    publishedMs: Date.now() - daysAgo * DAY_MS,
    availability: "available",
    computedTitle: `Round ${videoId}`,
    style: 1,
  });
}

async function addUser(id: string, email = `${id}@example.com`) {
  const now = new Date();
  await db.insert(schema.user).values({ id, name: id, email, emailVerified: true, createdAt: now, updatedAt: now });
}

beforeEach(async () => {
  db = drizzle(await freshSchemaClient(), { schema });
  resetDigestTables();
  admin = { isAdmin: true, email: "admin@example.com" };
  for (const key of Object.keys(env)) delete env[key];
  Object.assign(resend, { keys: [], batches: [], error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("admin only", () => {
  it("answers 403 to everyone but an admin, on every method", async () => {
    admin = { isAdmin: false, email: "user@example.com" };
    expect((await get()).status).toBe(403);
    expect((await patch({ enabled: true })).status).toBe(403);
    expect((await post({ recipients: ["admin@example.com"] })).status).toBe(403);
    expect(resend.batches).toHaveLength(0);
  });
});

describe("GET", () => {
  it("is off by default, never sent, and says nothing is new on an empty library", async () => {
    const body = await (await get()).json();
    expect(body).toMatchObject({
      enabled: false,
      lastSentAt: null,
      lastStatus: null,
      nothingNew: true,
      preview: null,
      canSend: false,
      schedule: { cron: "0 15 1 * *", intervalDays: 30 },
      recipients: [],
    });
    expect(new Date(body.nextSendAt).getUTCDate()).toBe(1);
  });

  it("previews the rendered digest, linked to the request's origin, and lists opted-in recipients", async () => {
    await addUser("u1");
    await addUser("u2");
    await addVideo("new1", 2);
    await addVideo("old1", 40);
    env.RESEND_API_KEY = "re_test";
    const body = await (await get()).json();
    expect(body.nothingNew).toBe(false);
    expect(body.counts).toMatchObject({ files: 0, rounds: 1 });
    expect(body.canSend).toBe(true);
    expect(body.preview.html).toContain("Round new1 -> https://debate-ai.com/videos");
    expect(body.preview.html).not.toContain("old1");
    expect(body.preview.text).toBe("digest text");
    expect(body.preview.subject).toContain("Subject of digest");
    expect(body.recipients).toEqual([
      { email: "u1@example.com", name: "u1" },
      { email: "u2@example.com", name: "u2" },
    ]);
    expect(resend.batches).toHaveLength(0);
  });
});

describe("PATCH", () => {
  it("turns scheduled sending on and off, and rejects anything else", async () => {
    expect((await patch({ enabled: true })).status).toBe(200);
    expect((await (await get()).json()).enabled).toBe(true);
    expect((await patch({ enabled: false })).status).toBe(200);
    expect((await (await get()).json()).enabled).toBe(false);
    expect((await patch({ enabled: "yes" })).status).toBe(400);
    expect((await patch("not json")).status).toBe(400);
  });
});

describe("POST (manual send)", () => {
  it("sends to the selected recipients only, even though other accounts exist", async () => {
    await addUser("u1");
    await addUser("u2");
    await addVideo("new1", 1);
    env.RESEND_API_KEY = "re_test";

    const res = await post({ recipients: ["u1@example.com", "extra@school.edu"] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      to: ["u1@example.com", "extra@school.edu"],
      sent: 2,
      failed: 0,
    });
    expect(resend.batches).toHaveLength(1);
    expect(resend.batches[0]).toHaveLength(2);
    expect(resend.batches[0].map((message) => message.to[0]).sort()).toEqual(["extra@school.edu", "u1@example.com"]);
    expect(resend.batches[0][0].subject).toMatch(/^\[Test\] Subject of digest/);
    expect((await (await get()).json()).lastSentAt).toBeNull();
  });

  it("defaults to the signed-in admin when no recipients are provided", async () => {
    await addVideo("new1", 1);
    env.RESEND_API_KEY = "re_test";
    const res = await post();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, to: ["admin@example.com"], sent: 1 });
    expect(resend.batches[0][0].to).toEqual(["admin@example.com"]);
  });

  it("does not need scheduled sending to be on", async () => {
    await addVideo("new1", 1);
    env.RESEND_API_KEY = "re_test";
    expect((await (await get()).json()).enabled).toBe(false);
    expect((await post({ recipients: ["admin@example.com"] })).status).toBe(200);
  });

  it("explains an empty digest (409), a missing provider (503), bad addresses (400) and a provider error (502)", async () => {
    env.RESEND_API_KEY = "re_test";
    expect((await post({ recipients: ["admin@example.com"] })).status).toBe(409);
    await addVideo("new1", 1);
    delete env.RESEND_API_KEY;
    expect((await post({ recipients: ["admin@example.com"] })).status).toBe(503);
    env.RESEND_API_KEY = "re_test";
    expect((await post({ recipients: ["not-an-email"] })).status).toBe(400);
    expect((await post({ recipients: [] })).status).toBe(400);
    resend.error = { message: "rejected" };
    const res = await post({ recipients: ["admin@example.com"] });
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("rejected");
  });
});
