import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  createMissingSchemaObjects,
  ensureSchemaOnce,
  isSchemaReady,
  planMissingSchemaObjects,
  resetSchemaGuards,
  schemaObjectOf,
  SCHEMA_RETRY_COOLDOWN_MS,
  SCHEMA_RETRY_JITTER_MS,
} from "../schema-guard";

const DDL = [
  `CREATE TABLE IF NOT EXISTS "widgets" ("id" text PRIMARY KEY NOT NULL, "name" text)`,
  `CREATE INDEX IF NOT EXISTS "idx_widgets_name" ON "widgets" ("name")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS \`widgets_id_unique\` ON \`widgets\` (\`id\`)`,
];

/** A libSQL database whose `run`/`all` calls are recorded, the way D1 would see them. */
function recordedDb() {
  const db = drizzle(createClient({ url: ":memory:" }));
  const statements: string[] = [];
  const record = (query: unknown) => {
    if (typeof query === "string") return statements.push(query);
    const chunks = (query as { queryChunks?: Array<{ value?: unknown }> }).queryChunks ?? [];
    statements.push(chunks.map((chunk) => (Array.isArray(chunk.value) ? chunk.value.join("") : "?")).join(""));
  };
  const run = db.run.bind(db);
  const all = db.all.bind(db);
  Object.assign(db, {
    run: (query: Parameters<typeof run>[0]) => (record(query), run(query)),
    all: (query: Parameters<typeof all>[0]) => (record(query), all(query)),
  });
  return { db, statements };
}

const overloaded = () => new Error("D1 DB is overloaded. Too many resources consumed within a 10 second window.");

beforeEach(() => resetSchemaGuards());
afterEach(() => vi.useRealTimers());

describe("schemaObjectOf", () => {
  it("names the table or index a CREATE makes, however it is quoted", () => {
    expect(DDL.map(schemaObjectOf)).toEqual([
      { type: "table", name: "widgets" },
      { type: "index", name: "idx_widgets_name" },
      { type: "index", name: "widgets_id_unique" },
    ]);
    expect(schemaObjectOf("CREATE TABLE plain (id integer)")).toEqual({ type: "table", name: "plain" });
    expect(schemaObjectOf(`ALTER TABLE "user" ADD COLUMN "role" text`)).toBeNull();
  });
});

describe("planMissingSchemaObjects", () => {
  it("keeps only statements whose object is absent, and anything unnamed", () => {
    const alter = `ALTER TABLE "widgets" ADD COLUMN "x" text`;
    expect(planMissingSchemaObjects([...DDL, alter], ["widgets", "WIDGETS_ID_UNIQUE"])).toEqual([DDL[1], alter]);
  });
});

describe("createMissingSchemaObjects", () => {
  it("creates what is missing, then sends no DDL at all once it exists", async () => {
    const { db, statements } = recordedDb();
    expect(await createMissingSchemaObjects(db, DDL)).toEqual(DDL);
    statements.length = 0;

    expect(await createMissingSchemaObjects(db, DDL)).toEqual([]);
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatch(/^SELECT name FROM sqlite_master/);
  });

  it("creates only the one object that went missing", async () => {
    const { db } = recordedDb();
    await createMissingSchemaObjects(db, DDL);
    await db.run(`DROP INDEX "idx_widgets_name"`);
    expect(await createMissingSchemaObjects(db, DDL)).toEqual([DDL[1]]);
  });
});

describe("ensureSchemaOnce", () => {
  it("runs once per isolate and shares the run between concurrent callers", async () => {
    const init = vi.fn(async () => {});
    await Promise.all([ensureSchemaOnce("k", init), ensureSchemaOnce("k", init)]);
    await ensureSchemaOnce("k", init);
    expect(init).toHaveBeenCalledTimes(1);
    expect(isSchemaReady("k")).toBe(true);
  });

  it("after a failure, skips the check without touching D1 until a jittered cooldown passes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const init = vi.fn().mockRejectedValueOnce(overloaded()).mockResolvedValueOnce(undefined);
    await expect(ensureSchemaOnce("k", init, () => 0.5)).rejects.toThrow(/overloaded/);

    // A burst of requests inside the cooldown: no retry storm.
    for (let i = 0; i < 50; i++) await ensureSchemaOnce("k", init);
    vi.setSystemTime(SCHEMA_RETRY_COOLDOWN_MS + SCHEMA_RETRY_JITTER_MS * 0.5 - 1);
    await ensureSchemaOnce("k", init);
    expect(init).toHaveBeenCalledTimes(1);
    expect(isSchemaReady("k")).toBe(false);

    vi.setSystemTime(SCHEMA_RETRY_COOLDOWN_MS + SCHEMA_RETRY_JITTER_MS * 0.5);
    await ensureSchemaOnce("k", init);
    expect(init).toHaveBeenCalledTimes(2);
    expect(isSchemaReady("k")).toBe(true);
  });
});
