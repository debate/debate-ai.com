import { beforeEach, describe, expect, it } from "vite-plus/test";
import { like, sql } from "drizzle-orm";
import type { AuthorsDataset } from "@debate-ai/help-docs/lib/authors/types";
import { authorsDatasetForTests } from "./authors-dataset";
import { debateCards } from "@/lib/database/schema";
import { freshSchemaDb } from "@/lib/database/__tests__/schema-sql";
import { buildCardSearchWhere } from "@/lib/search/debate-card-search";
import { createCardFts, resetCardFtsMemo, searchCardsRanked, buildFtsMatch } from "@/lib/search/card-fts";
import {
  AUTHORS_REF_SOURCE_PREFIX,
  authorsDatasetToDebateCards,
} from "../authors-to-debate-cards";
import { buildAuthorSeedStatements } from "../seed-sql";
import {
  countAuthorsSharedCiteCards,
  ensureAuthorsSharedCitesSeeded,
  seedAuthorsSharedCites,
  seedAuthorsSharedCitesFromSql,
} from "../ingest-authors-shared-cites";

const dataset = authorsDatasetForTests();

/** Smaller fixture so SQL tests stay fast. */
function sampleDataset(): AuthorsDataset {
  const citations = dataset.citations.filter((citation) => citation.quoteText.trim()).slice(0, 12);
  const authorIds = new Set(citations.flatMap((citation) => citation.authors.map((link) => link.authorId)));
  return {
    ...dataset,
    collections: [...new Set(citations.map((citation) => citation.collection))],
    authors: dataset.authors.filter((author) => authorIds.has(author.id)),
    citations,
  };
}

describe("seedAuthorsSharedCites", () => {
  beforeEach(() => {
    resetCardFtsMemo();
  });

  it("upserts authors-ref cards into debate_cards and is idempotent", async () => {
    const db = await freshSchemaDb();
    const sample = sampleDataset();
    const expected = authorsDatasetToDebateCards(sample).length;

    const first = await seedAuthorsSharedCites(db, sample, { actor: "test" });
    expect(first.imported).toBe(expected);
    expect(first.seeded).toBe(true);
    expect(await countAuthorsSharedCiteCards(db)).toBe(expected);

    const second = await seedAuthorsSharedCites(db, sample, { actor: "test" });
    expect(second.imported).toBe(expected);
    expect(await countAuthorsSharedCiteCards(db)).toBe(expected);

    const rows = await db
      .select({ sourceFile: debateCards.sourceFile })
      .from(debateCards)
      .where(like(debateCards.sourceFile, `${AUTHORS_REF_SOURCE_PREFIX}%`));
    expect(rows.every((row) => row.sourceFile.startsWith(AUTHORS_REF_SOURCE_PREFIX))).toBe(true);
  });

  it("makes those cards match Shared Cites text and author filters", async () => {
    const db = await freshSchemaDb();
    // FTS triggers must exist before insert so new rows are indexed.
    await createCardFts(db);
    const sample = sampleDataset();
    await seedAuthorsSharedCites(db, sample, { actor: "test" });

    const needle =
      sample.citations[0]!.quoteText
        .trim()
        .split(/\s+/)
        .map((word) => word.replace(/[^A-Za-z]/g, ""))
        .find((word) => word.length > 5) ?? "debate";
    const fts = await searchCardsRanked(db, buildFtsMatch(needle), undefined, 20);
    expect(fts.length).toBeGreaterThan(0);

    const author = sample.authors.find((candidate) => candidate.id === sample.citations[0]!.authors[0]?.authorId);
    const family = author?.sortName.split(",")[0]?.trim() ?? "Albert";
    const filtered = await db
      .select({ id: debateCards.id, cite: debateCards.cite })
      .from(debateCards)
      .where(buildCardSearchWhere({ author: family }));
    expect(filtered.some((row) => row.cite.toLowerCase().startsWith(family.toLowerCase()))).toBe(true);
  });

  it("ensure is a no-op once authors-ref cards already exist", async () => {
    const db = await freshSchemaDb();
    const sample = sampleDataset();
    await seedAuthorsSharedCites(db, sample, { actor: "test" });
    const again = await ensureAuthorsSharedCitesSeeded(db, { actor: "test" });
    expect(again.alreadyPresent).toBe(true);
    expect(again.seeded).toBe(false);
    expect(again.cards).toBe(await countAuthorsSharedCiteCards(db));
  });

  it("ensure seeds Shared Cites from the authors SQL tables", async () => {
    const db = await freshSchemaDb();
    const sample = sampleDataset();
    await db.batch(buildAuthorSeedStatements(sample).map((statement) => db.run(sql.raw(statement))) as never);
    const seeded = await seedAuthorsSharedCitesFromSql(db, { actor: "test" });
    expect(seeded.cards).toBe(sample.citations.length);
    const again = await ensureAuthorsSharedCitesSeeded(db, { actor: "test" });
    expect(again.alreadyPresent).toBe(true);
  });
});

describe("sampleDataset coverage", () => {
  it("builds a non-empty fixture", () => {
    const sample = sampleDataset();
    expect(sample.citations.length).toBe(12);
    expect(authorsDatasetToDebateCards(sample).length).toBe(12);
  });
});
