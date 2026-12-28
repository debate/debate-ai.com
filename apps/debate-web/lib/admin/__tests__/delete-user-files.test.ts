/**
 * @fileoverview Deleting an account also deletes its recordings from the
 * `ROUND_RECORDINGS` bucket: which files go, which stay, and what happens to
 * the account when the bucket fails. Real drizzle schema in memory, with an
 * in-memory bucket that pages and caps deletes the way R2 does.
 */
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import * as schema from "@/lib/database/schema";
import { rebuttalRedos, user } from "@/lib/database/schema";

const state = vi.hoisted(() => ({ db: null as unknown, env: {} as Record<string, unknown> }));

vi.mock("@/lib/database/context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/database/context")>()),
  getDBFromContext: async () => state.db,
  getCloudflareContext: () => ({ env: state.env }),
}));
vi.mock("@/lib/auth/admin", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/admin")>()),
  getAdminAccess: async () => ({ isAdmin: true, email: "admin@example.com" }),
}));

const { deleteUserAccount } = await import("../delete-user");
const { DELETE } = await import("@/app/api/admin/users/[id]/route");

const PAGE = 1000;
let files: Set<string>;
let bucket: { put: unknown; list: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> };

async function freshDb(dropRedos = false) {
  const client = await freshSchemaClient();
  if (dropRedos) await client.execute("DROP TABLE rebuttal_redos");
  const db = drizzle(client, { schema });
  const now = new Date("2026-12-01");
  await db.insert(user).values(
    ["user1", "user10", "judge"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })),
  );
  state.db = db;
  return db;
}

const redo = (id: string, judgeId: string, studentId: string | null) => ({
  id,
  roundKey: `${judgeId}:r1`,
  format: "policy",
  judgeId,
  studentId,
  studentEmail: "student@example.com",
  side: "aff",
  speech: "2AR",
});

beforeEach(() => {
  files = new Set();
  bucket = {
    put: async () => undefined,
    list: vi.fn(async ({ prefix, cursor }: { prefix: string; cursor?: string }) => {
      const matching = [...files].filter((key) => key.startsWith(prefix)).sort();
      const from = Number(cursor ?? 0);
      const truncated = from + PAGE < matching.length;
      return {
        objects: matching.slice(from, from + PAGE).map((key) => ({ key, size: 1, uploaded: new Date() })),
        truncated,
        cursor: truncated ? String(from + PAGE) : undefined,
      };
    }),
    delete: vi.fn(async (keys: string | string[]) => {
      const list = [keys].flat();
      if (list.length > 1000) throw new Error("too many keys");
      for (const key of list) files.delete(key);
    }),
  };
  state.env = { ROUND_RECORDINGS: bucket };
});

afterEach(() => vi.restoreAllMocks());

describe("deleting an account's recordings", () => {
  it("deletes the user's round recordings and nobody else's", async () => {
    const db = await freshDb();
    files = new Set([
      "round-recordings/user1/r1/round.mp3",
      "round-recordings/user1/r2/manifest.json",
      "round-recordings/user10/r1/round.mp3",
      "live-rounds/stream/0.webm",
      "site-feedback/a.webm",
    ]);

    await deleteUserAccount(db as never, "user1");

    expect([...files].sort()).toEqual([
      "live-rounds/stream/0.webm",
      "round-recordings/user10/r1/round.mp3",
      "site-feedback/a.webm",
    ]);
  });

  it("deletes the takes of redos the user judged or was assigned", async () => {
    const db = await freshDb();
    await db.insert(rebuttalRedos).values([
      redo("as-student", "judge", "user1"),
      redo("as-judge", "user1", "user10"),
      redo("unrelated", "judge", "user10"),
    ]);
    files = new Set(["as-student", "as-judge", "unrelated"].map((id) => `rebuttal-redos/${id}/take`));

    await deleteUserAccount(db as never, "user1");

    expect([...files]).toEqual(["rebuttal-redos/unrelated/take"]);
    expect((await db.select().from(rebuttalRedos)).map((row) => row.id)).toEqual(["unrelated"]);
  });

  it("follows every page and stays within R2's delete limit", async () => {
    const db = await freshDb();
    files = new Set(Array.from({ length: 2500 }, (_, i) => `round-recordings/user1/r${i}/round.mp3`));

    await deleteUserAccount(db as never, "user1");

    expect(files.size).toBe(0);
    expect(bucket.list).toHaveBeenCalledTimes(3);
    expect(bucket.delete).toHaveBeenCalledTimes(3);
  });

  it("keeps the account when the bucket fails, so the delete can be repeated", async () => {
    const db = await freshDb();
    vi.spyOn(console, "error").mockImplementation(() => {});
    files = new Set(["round-recordings/user1/r1/round.mp3"]);
    bucket.delete.mockRejectedValueOnce(new Error("R2 is down"));
    const request = () =>
      DELETE(new NextRequest("http://localhost/api/admin/users/user1", { method: "DELETE" }), {
        params: Promise.resolve({ id: "user1" }),
      });

    expect((await request()).status).toBe(500);
    expect(await db.select().from(user).where(eq(user.id, "user1"))).toHaveLength(1);

    expect((await request()).status).toBe(200);
    expect(await db.select().from(user).where(eq(user.id, "user1"))).toHaveLength(0);
    expect(files.size).toBe(0);
  });

  it("still deletes the account without a bucket or a redo table", async () => {
    const db = await freshDb(true);
    state.env = {};
    expect(await deleteUserAccount(db as never, "user1")).toMatchObject({ id: "user1" });
  });

  it("touches no files for an unknown account", async () => {
    const db = await freshDb();
    expect(await deleteUserAccount(db as never, "missing")).toBeNull();
    expect(bucket.list).not.toHaveBeenCalled();
    expect(bucket.delete).not.toHaveBeenCalled();
  });
});
