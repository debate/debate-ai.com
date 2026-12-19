/**
 * @fileoverview `GET /api/topic-starters/all` pages the bulk export so the
 * Worker never materializes the whole library (content included) in one go.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { generateSQLiteDrizzleJson, generateSQLiteMigration } from "drizzle-kit/api";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import * as schema from "../../database/schema";
import { topicStarterItems } from "../../database/schema";

const access = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("@/lib/database/context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/database/context")>()),
  getDBFromContext: async () => access.db,
  getCorpusDBFromContext: async () => access.db,
}));

const { GET } = await import("@/app/api/topic-starters/all/route");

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
    { id: 1, title: "A", content: "ca", published: true },
    { id: 2, title: "B", content: "cb", published: true },
    { id: 3, title: "C", content: "cc", published: false },
    { id: 4, title: "D", content: "cd", published: true },
    { id: 5, title: "E", content: "ce", published: true },
    { id: 6, title: "F", content: "cf", published: true },
  ]);
});

function get(query = "") {
  return GET(new NextRequest(`http://localhost/api/topic-starters/all${query}`));
}

describe("GET /api/topic-starters/all", () => {
  it("pages published rows with content and a nextAfter cursor", async () => {
    const first = await (await get("?limit=2")).json();
    expect(first).toMatchObject({
      limit: 2,
      nextAfter: 2,
      items: [
        { id: 1, content: "ca" },
        { id: 2, content: "cb" },
      ],
    });

    const second = await (await get(`?after=${first.nextAfter}&limit=2`)).json();
    expect(second.items.map((item: { id: number }) => item.id)).toEqual([4, 5]);
    expect(second.nextAfter).toBe(5);

    const last = await (await get(`?after=${second.nextAfter}&limit=2`)).json();
    expect(last.items).toEqual([expect.objectContaining({ id: 6, content: "cf" })]);
    expect(last.nextAfter).toBeNull();
  });

  it("clamps a huge limit and ignores a bad after", async () => {
    const res = await (await get("?limit=999&after=-3")).json();
    expect(res.limit).toBe(10);
    expect(res.items).toHaveLength(5);
    expect(res.nextAfter).toBeNull();
  });
});
