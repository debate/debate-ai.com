/**
 * @fileoverview `GET /api/topic-starters` must stay lean: metadata only, no
 * `.cmir` bodies. Selecting content for the capped catalogue OOMed production
 * (`exceededMemory` on d-ebate-app, ~34 MB for 100 rows).
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { generateSQLiteDrizzleJson, generateSQLiteMigration } from "drizzle-kit/api";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import * as schema from "../../database/schema";
import { topicStarterItems } from "../../database/schema";

const access = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("@/lib/database/context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/database/context")>()),
  getDBFromContext: async () => access.db,
  getCorpusDBFromContext: async () => access.db,
}));

const { GET } = await import("@/app/api/topic-starters/route");

type DB = ReturnType<typeof drizzle<typeof schema>>;
let db: DB;

beforeAll(async () => {
  const ddl = await generateSQLiteMigration(await generateSQLiteDrizzleJson({}), await generateSQLiteDrizzleJson(schema));
  const client = createClient({ url: ":memory:" });
  for (const statement of ddl) await client.execute(statement);
  db = drizzle(client, { schema });
  access.db = db;
});

beforeEach(async () => {
  await db.delete(topicStarterItems);
  await db.insert(topicStarterItems).values([
    { id: 1, title: "Aff", isFolder: true, published: true },
    {
      id: 2,
      title: "Warming 1AC",
      parentId: 1,
      content: "H4s".repeat(50_000),
      format: "cmir",
      published: true,
      author: "Ana",
      quoteCount: 3,
    },
    { id: 3, title: "Draft", parentId: 1, content: "secret", published: false },
    { id: 4, title: "Neg", isFolder: true, published: true },
  ]);
});

describe("GET /api/topic-starters", () => {
  it("returns published rows without content and marks them indexOnly", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      limit: number;
      items: Array<{
        id: number;
        title: string;
        content: string;
        indexOnly?: boolean;
        isFolder: boolean;
        author?: string | null;
        quoteCount?: number | null;
      }>;
    };
    expect(body.limit).toBe(100);
    expect(body.items.map((item) => item.id).sort()).toEqual([1, 2, 4]);
    expect(body.items.every((item) => item.content === "" && item.indexOnly === true)).toBe(true);
    // Folders first, then title.
    expect(body.items.map((item) => item.title)).toEqual(["Aff", "Neg", "Warming 1AC"]);
    const file = body.items.find((item) => item.id === 2)!;
    expect(file).toMatchObject({ author: "Ana", quoteCount: 3, isFolder: false });
    // Response stays tiny even when the DB row's body is huge.
    expect(JSON.stringify(body).length).toBeLessThan(2_000);
  });
});
