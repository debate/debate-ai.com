import { renderToStaticMarkup } from "react-dom/server";
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { authorsDatasetForTests } from "./authors-dataset";
import { buildAuthorSeedStatements } from "../seed-sql";
import { freshSchemaDb } from "@/lib/database/__tests__/schema-sql";

const dataset = authorsDatasetForTests();

let current: unknown;
vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => current,
  getCorpusDBFromContext: async () => current,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

describe("authors pages", () => {
  beforeEach(async () => {
    const db = await freshSchemaDb();
    await db.batch(buildAuthorSeedStatements(dataset).map((statement) => db.run(sql.raw(statement))) as never);
    current = db;
    const { resetEnsuredAuthorTables } = await import("../ensure-tables");
    resetEnsuredAuthorTables();
  });

  it("renders the index with a search result", async () => {
    const { default: Page } = await import("../../../app/authors/page");
    const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ q: "pinker" }) }));
    expect(html).toContain("/authors/steven-pinker");
  });

  it("renders an author's cards with quotations", async () => {
    const { default: Page } = await import("../../../app/authors/[slug]/page");
    const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ slug: "steven-pinker" }) }));
    expect(html).toContain("Steven Pinker");
    expect(html).toContain("<details");
    expect(html).toContain("application/ld+json");
  });

  it("redirects a near-miss slug to search and 404s nonsense", async () => {
    const { default: Page } = await import("../../../app/authors/[slug]/page");
    await expect(Page({ params: Promise.resolve({ slug: "pinker" }) })).rejects.toThrow(/REDIRECT \/authors\?q=/);
    await expect(Page({ params: Promise.resolve({ slug: "zzzzqqq" }) })).rejects.toThrow("NOT_FOUND");
  });
});
