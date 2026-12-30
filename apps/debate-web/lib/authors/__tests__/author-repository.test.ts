import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { sql } from "drizzle-orm";
import { authorsDatasetForTests } from "./authors-dataset";
import { buildAuthorSeedStatements } from "../seed-sql";
import { listAuthorsFromDataset, profileFromDataset } from "../author-queries";
import { freshSchemaDb } from "@/lib/database/__tests__/schema-sql";

const dataset = authorsDatasetForTests();

let current: unknown;
vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => current,
  getCorpusDBFromContext: async () => current,
}));

async function repository() {
  const { resetEnsuredAuthorTables } = await import("../ensure-tables");
  resetEnsuredAuthorTables();
  return import("../author-repository");
}

describe("author repository", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("returns an empty index when the database is unreachable", async () => {
    current = {
      run: async () => {
        throw new Error("no database");
      },
    };
    const { listAuthors, getAuthorProfile } = await repository();
    const page = await listAuthors({ q: "pinker" });
    expect(page.source).toBe("sql");
    expect(page.authors).toEqual([]);
    expect(await getAuthorProfile("steven-pinker")).toBeNull();
  });

  it("returns an empty index while the tables are empty", async () => {
    current = await freshSchemaDb();
    const { listAuthors, getAuthorProfile } = await repository();
    expect((await listAuthors()).source).toBe("sql");
    expect((await listAuthors()).authors).toEqual([]);
    expect(await getAuthorProfile("steven-pinker")).toBeNull();
  });

  describe("once seeded", () => {
    beforeEach(async () => {
      const db = await freshSchemaDb();
      await db.batch(buildAuthorSeedStatements(dataset).map((statement) => db.run(sql.raw(statement))) as never);
      current = db;
    });

    it("answers the index from SQL, identically to the docs dataset", async () => {
      const { listAuthors } = await repository();
      for (const params of [{}, { page: 3, pageSize: 20 }, { q: "wachowski" }, { q: "zizek" }, { q: "synergy" }, { q: "van munster" }, { q: "nobody-like-this" }]) {
        const fromSql = await listAuthors(params);
        const fromDocs = listAuthorsFromDataset(dataset, params);
        expect(fromSql.source).toBe("sql");
        expect({ ...fromSql, source: "json" }).toEqual(fromDocs);
      }
    });

    it("answers an author's page from SQL, identically to the docs dataset", async () => {
      const { getAuthorProfile } = await repository();
      for (const slug of ["slavoj-zizek", "michael-c-williams", "keith-krause", "cleveland-clinic", "ryan-galloway", "alex-gulakov"]) {
        const fromSql = await getAuthorProfile(slug);
        expect(fromSql?.source).toBe("sql");
        expect({ ...fromSql!, source: "json" }).toEqual(profileFromDataset(dataset, slug));
      }
    });

    it("answers an unknown slug with null", async () => {
      const { getAuthorProfile } = await repository();
      expect(await getAuthorProfile("nobody")).toBeNull();
    });

    it("lists a sitemap entry per author from SQL", async () => {
      const { getAuthorSitemapEntries } = await repository();
      const entries = await getAuthorSitemapEntries();
      expect(entries).toHaveLength(dataset.authors.length);
      expect(entries[0]!.path).toMatch(/^\/authors\/[a-z0-9-]+$/);
    });
  });
});
