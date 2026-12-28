/**
 * @fileoverview `/api/round-recordings` (upload, list and delete, against an
 * in-memory bucket) and `/api/emails/unsubscribe` (signed-link and settings flows,
 * against a real SQLite database).
 */

import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>> | null;
let signedInAs: string | null = "alex";
let sessionEmail: string | null = "alex@example.com";
let bucket: ReturnType<typeof memoryBucket> | null;

function memoryBucket(pageSize = 1000) {
  const objects = new Map<string, { value: ArrayBuffer; contentType?: string }>();
  return {
    objects,
    put: vi.fn(async (key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }) => {
      objects.set(key, { value, contentType: options?.httpMetadata?.contentType });
    }),
    get: vi.fn(),
    list: vi.fn(async ({ prefix, cursor }: { prefix: string; cursor?: string }) => {
      const keys = [...objects.keys()].filter((key) => key.startsWith(prefix)).sort();
      const start = cursor ? Number(cursor) : 0;
      const page = keys.slice(start, start + pageSize);
      const truncated = start + pageSize < keys.length;
      return {
        objects: page.map((key) => ({ key, size: objects.get(key)!.value.byteLength, uploaded: new Date("2026-01-02T03:04:05Z") })),
        truncated,
        cursor: truncated ? String(start + pageSize) : undefined,
      };
    }),
    delete: vi.fn(async (keys: string | string[]) => {
      if (Array.isArray(keys) && keys.length > 1000) throw new Error("too many keys");
      for (const key of [keys].flat()) objects.delete(key);
    }),
  };
}

vi.mock("@/lib/database/context", () => ({
  getCloudflareContext: () => null,
  getDBFromContext: async () => {
    if (!db) throw new Error("no database");
    return db;
  },
  getCorpusDBFromContext: async () => {
    if (!db) throw new Error("no database");
    return db;
  },
}));
vi.mock("@/lib/auth/session", () => ({
  getUserId: async () => signedInAs,
  getUserIdOrUnavailable: async () => signedInAs,
  getSession: async () => (signedInAs ? { user: { id: signedInAs, email: sessionEmail } } : null),
}));
vi.mock("@/lib/round-recordings/storage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/round-recordings/storage")>()),
  getRoundRecordingsBucket: () => bucket,
}));

const recordings = await import("@/app/api/round-recordings/route");
const unsubscribe = await import("@/app/api/emails/unsubscribe/route");
const { signUnsubscribeToken, isEmailUnsubscribed } = await import("@/lib/emails/unsubscribe");

const upload = async (query: string, body: BodyInit | null, headers: Record<string, string> = {}) =>
  (await recordings.PUT(
    new Request(`https://debate-ai.com/api/round-recordings?${query}`, { method: "PUT", body, headers }),
  ))!;
const list = async (query: string) =>
  (await recordings.GET(new Request(`https://debate-ai.com/api/round-recordings?${query}`)))!;

describe("/api/round-recordings", () => {
  beforeEach(() => {
    signedInAs = "alex";
    bucket = memoryBucket();
  });

  it("needs a session and a configured bucket", async () => {
    signedInAs = null;
    expect((await upload("roundId=r1&name=a.webm", "x", { "content-type": "video/webm" })).status).toBe(401);
    expect((await list("roundId=r1")).status).toBe(401);
    signedInAs = "alex";
    bucket = null;
    const res = await list("roundId=r1");
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("Recording storage is not configured");
  });

  it("stores an upload under the caller's own folder", async () => {
    const res = await upload("roundId=r1&name=speech.webm", "bytes", { "content-type": "video/webm; codecs=vp9" });
    expect(await res.json()).toEqual({ key: "round-recordings/alex/r1/speech.webm" });
    const stored = bucket!.objects.get("round-recordings/alex/r1/speech.webm");
    expect(stored?.contentType).toBe("video/webm; codecs=vp9");
    expect(stored?.value.byteLength).toBe(5);
  });

  it("rejects bad ids and names, disallowed types, empty bodies and oversized uploads", async () => {
    const webm = { "content-type": "video/webm" };
    expect((await upload("roundId=../x&name=a.webm", "x", webm)).status).toBe(400);
    expect((await upload("roundId=r1&name=..%2Fa.webm", "x", webm)).status).toBe(400);
    expect((await upload("roundId=r1", "x", webm)).status).toBe(400);
    expect((await upload("roundId=r1&name=a.exe", "x", { "content-type": "application/x-msdownload" })).status).toBe(415);
    expect((await upload("roundId=r1&name=a.webm", "x", { "content-length": String(96 * 1024 * 1024), ...webm })).status).toBe(413);
    expect((await upload("roundId=r1&name=a.webm", null, webm)).status).toBe(400);
    expect((await upload("roundId=r1&name=a.webm", "", webm)).status).toBe(400);
    expect(bucket!.objects.size).toBe(0);
  });

  it("lists only the caller's files for a round, following pagination", async () => {
    bucket = memoryBucket(2);
    for (const name of ["a.webm", "b.webm", "c.json"]) {
      await upload(`roundId=r1&name=${name}`, "x", { "content-type": name.endsWith("json") ? "application/json" : "video/webm" });
    }
    await upload("roundId=r2&name=other.webm", "x", { "content-type": "video/webm" });
    signedInAs = "sam";
    await upload("roundId=r1&name=sams.webm", "x", { "content-type": "video/webm" });
    signedInAs = "alex";

    const res = await list("roundId=r1");
    const { files } = await res.json();
    expect(files.map((file: { name: string }) => file.name)).toEqual(["a.webm", "b.webm", "c.json"]);
    expect(files[0]).toMatchObject({ key: "round-recordings/alex/r1/a.webm", size: 1, uploaded: "2026-01-02T03:04:05.000Z" });
    expect(bucket.list).toHaveBeenCalledTimes(2);
    expect((await list("roundId=bad/id")).status).toBe(400);
  });

  describe("every saved recording", () => {
    const audio = { "content-type": "audio/mpeg" };
    const json = { "content-type": "application/json" };
    const webm = { "content-type": "video/webm" };
    const listAll = async () => (await (await list("")).json()).recordings;
    const remove = async (query: string) =>
      (await recordings.DELETE(new Request(`https://debate-ai.com/api/round-recordings?${query}`, { method: "DELETE" })))!;

    beforeEach(async () => {
      db = drizzle(await freshSchemaClient(), { schema });
      const now = new Date();
      for (const id of ["alex", "sam"]) {
        await db.insert(schema.user).values({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now });
      }
    });

    it("sums each round's files, newest first, across pages and only for the caller", async () => {
      bucket = memoryBucket(2);
      await upload("roundId=11&name=round.mp3", "12345", audio);
      await upload("roundId=11&name=video-1AC-Ana.webm", "123", webm);
      await upload("roundId=11&name=manifest.json", "{}", json);
      await upload("roundId=practice&name=round.mp3", "1", audio);
      signedInAs = "sam";
      await upload("roundId=99&name=round.mp3", "1", audio);
      signedInAs = "alex";
      const listing = bucket.list.getMockImplementation()!;
      bucket.list.mockImplementation(async (options) => {
        const page = await listing(options);
        for (const object of page.objects) if (object.key.includes("/practice/")) object.uploaded = new Date("2026-02-01T00:00:00Z");
        return page;
      });

      expect(await listAll()).toEqual([
        { roundId: "practice", title: null, savedAt: "2026-02-01T00:00:00.000Z", size: 1, clips: 0, audioKey: "round-recordings/alex/practice/round.mp3", complete: false },
        { roundId: "11", title: null, savedAt: "2026-01-02T03:04:05.000Z", size: 10, clips: 1, audioKey: "round-recordings/alex/11/round.mp3", complete: true },
      ]);
    });

    it("names a recording after the caller's own saved round", async () => {
      await db!.insert(schema.savedRounds).values([
        { userId: "alex", clientId: 11, label: "Glenbrooks R3", data: "{}" },
        { userId: "alex", clientId: 12, label: "", data: "{}" },
        { userId: "sam", clientId: 13, label: "Sam's round", data: "{}" },
      ]);
      for (const id of [11, 12, 13]) await upload(`roundId=${id}&name=round.mp3`, "x", audio);
      const titles = Object.fromEntries((await listAll()).map((r: { roundId: string; title: string }) => [r.roundId, r.title]));
      expect(titles).toEqual({ 11: "Glenbrooks R3", 12: "Untitled round", 13: null });
    });

    it("names more recordings than one query can bind", async () => {
      const ids = Array.from({ length: 95 }, (_, index) => index + 1);
      await db!.insert(schema.savedRounds).values(ids.map((id) => ({ userId: "alex", clientId: id, label: `Round ${id}`, data: "{}" })));
      for (const id of ids) await upload(`roundId=${id}&name=round.mp3`, "x", audio);
      const all: Array<{ roundId: string; title: string }> = await listAll();
      expect(all).toHaveLength(95);
      expect(all.every(({ roundId, title }) => title === `Round ${roundId}`)).toBe(true);
    });

    it("deletes every file of one round, manifest first, and nothing else", async () => {
      bucket = memoryBucket(2);
      for (const name of ["captions.vtt", "round.mp3", "manifest.json"]) {
        await upload(`roundId=11&name=${name}`, "x", name.endsWith("vtt") ? { "content-type": "text/vtt" } : name.endsWith("json") ? json : audio);
      }
      await upload("roundId=112&name=round.mp3", "x", audio);
      signedInAs = "sam";
      await upload("roundId=11&name=round.mp3", "x", audio);
      signedInAs = "alex";

      expect(await (await remove("roundId=11")).json()).toEqual({ deleted: 3 });
      expect([...bucket.objects.keys()].sort()).toEqual(["round-recordings/alex/112/round.mp3", "round-recordings/sam/11/round.mp3"]);
      expect(bucket.delete.mock.calls[0]).toEqual(["round-recordings/alex/11/manifest.json"]);
      expect(await (await remove("roundId=11")).json()).toEqual({ deleted: 0 });
    });

    it("leaves an unfinished save, still listed, when a delete fails part way", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      await upload("roundId=11&name=round.mp3", "x", audio);
      await upload("roundId=11&name=manifest.json", "{}", json);
      const deleting = bucket!.delete.getMockImplementation()!;
      bucket!.delete.mockImplementationOnce(deleting).mockRejectedValueOnce(new Error("R2 is down"));
      expect((await remove("roundId=11")).status).toBeGreaterThanOrEqual(500);
      expect(await listAll()).toMatchObject([{ roundId: "11", complete: false }]);
    });

    it("refuses to delete without a session or a valid round id", async () => {
      await upload("roundId=11&name=round.mp3", "x", audio);
      for (const query of ["", "roundId=", "roundId=..%2Fsam"]) expect((await remove(query)).status).toBe(400);
      signedInAs = null;
      expect((await remove("roundId=11")).status).toBe(401);
      expect((await list("")).status).toBe(401);
      expect(bucket!.objects.size).toBe(1);
    });
  });
});

describe("/api/emails/unsubscribe", () => {
  const post = (body: unknown) =>
    unsubscribe.POST(
      new NextRequest("https://debate-ai.com/api/emails/unsubscribe", {
        method: "POST",
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    );
  const get = (token: string) =>
    unsubscribe.GET(new NextRequest(`https://debate-ai.com/api/emails/unsubscribe?t=${encodeURIComponent(token)}`));

  beforeEach(async () => {
    signedInAs = "alex";
    sessionEmail = "alex@example.com";
    db = drizzle(await freshSchemaClient(), { schema });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("reports the state behind a signed link, and refuses a bad one", async () => {
    const token = signUnsubscribeToken("Reader@Example.com");
    expect(await (await get(token)).json()).toEqual({ email: "reader@example.com", unsubscribed: false });
    const bad = await get("garbage");
    expect(bad.status).toBe(400);
    expect((await get(`${token}x`)).status).toBe(400);
    db = null;
    expect((await get(token)).status).toBe(503);
  });

  it("unsubscribes and resubscribes through a signed link", async () => {
    const token = signUnsubscribeToken("reader@example.com");
    expect(await (await post({ token })).json()).toEqual({ email: "reader@example.com", unsubscribed: true });
    expect(await isEmailUnsubscribed(db!, "reader@example.com")).toBe(true);
    expect(await (await get(token)).json()).toEqual({ email: "reader@example.com", unsubscribed: true });

    expect(await (await post({ token, action: "resubscribe" })).json()).toEqual({ email: "reader@example.com", unsubscribed: false });
    expect(await isEmailUnsubscribed(db!, "reader@example.com")).toBe(false);
    expect((await post({ token: "garbage" })).status).toBe(400);
  });

  it("uses the signed-in account's email from settings, or one given explicitly", async () => {
    await post({});
    const [row] = await db!.select().from(schema.emailUnsubscribes);
    expect(row).toMatchObject({ email: "alex@example.com", source: "settings" });

    await post({ email: " Other@Example.com " });
    expect(await isEmailUnsubscribed(db!, "other@example.com")).toBe(true);
  });

  it("explains why it cannot act without a token or a usable email", async () => {
    expect((await post("{nope")).status).toBe(400);
    signedInAs = null;
    const anonymous = await post({});
    expect(anonymous.status).toBe(401);
    expect((await anonymous.json()).error).toBe("Sign in or provide a valid unsubscribe token.");

    const invalid = await post({ email: "not-an-email" });
    expect(invalid.status).toBe(401);

    signedInAs = "alex";
    sessionEmail = null;
    const noEmail = await post({});
    expect(noEmail.status).toBe(400);
    expect((await noEmail.json()).error).toBe("Your account has no email on file.");
  });

  it("reports a database failure as 503 and a write failure as 500", async () => {
    db = null;
    expect((await post({ email: "a@example.com" })).status).toBe(503);
    db = drizzle(await freshSchemaClient(), { schema });
    vi.spyOn(db, "insert").mockImplementation(() => {
      throw new Error("write failed");
    });
    const res = await post({ email: "a@example.com" });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Could not update email preferences." });
  });
});
