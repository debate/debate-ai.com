import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { sql } from "drizzle-orm";
import { authorsDatasetForTests } from "./authors-dataset";
import { buildAuthorSeedStatements } from "../seed-sql";
import { freshSchemaDb } from "@/lib/database/__tests__/schema-sql";

const dataset = authorsDatasetForTests();

let current: unknown;
vi.mock("@/lib/database/context", () => ({
  getCloudflareContext: () => ({ env: {} }),
  getDBFromContext: async () => current,
  getCorpusDBFromContext: async () => current,
}));

describe("authors seed", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("rebuilds the tables from the docs MDX", async () => {
    current = await freshSchemaDb();
    const { resetEnsuredAuthorTables } = await import("../ensure-tables");
    resetEnsuredAuthorTables();
    const { seedAuthorsIntoDb } = await import("../seed-authors-to-db");
    const result = await seedAuthorsIntoDb(current);
    expect(result.authors).toBe(dataset.authors.length);
    expect(result.citations).toBe(dataset.citations.length);
  });

  it("refuses to seed empty tables when the docs cannot be read and SQL is empty", async () => {
    current = await freshSchemaDb();
    vi.resetModules();
    vi.doMock("@debate-ai/help-docs/lib/authors/collect-authors", () => ({
      buildAuthorsDataset: () => {
        throw new Error("no fs");
      },
    }));
    const { resetEnsuredAuthorTables } = await import("../ensure-tables");
    resetEnsuredAuthorTables();
    const { seedAuthorsIntoDb } = await import("../seed-authors-to-db");
    await expect(seedAuthorsIntoDb(current)).rejects.toThrow(/empty|could not be read|docs/i);
  });

  it("round-trips the docs dataset through SQL", async () => {
    const db = await freshSchemaDb();
    await db.batch(buildAuthorSeedStatements(dataset).map((statement) => db.run(sql.raw(statement))) as never);
    const { resetEnsuredAuthorTables } = await import("../ensure-tables");
    resetEnsuredAuthorTables();
    const { loadAuthorsDatasetFromDb } = await import("../load-authors-dataset");
    const loaded = await loadAuthorsDatasetFromDb(db);
    expect(loaded.authors).toHaveLength(dataset.authors.length);
    expect(loaded.citations).toHaveLength(dataset.citations.length);
    expect(loaded.authors.find((author) => author.slug === "steven-pinker")?.name).toBe(
      dataset.authors.find((author) => author.slug === "steven-pinker")?.name,
    );
  });
});
