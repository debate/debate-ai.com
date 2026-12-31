/**
 * Rebuild an {@link AuthorsDataset} from the `authors`, `citations` and
 * `citation_authors` tables. Admin audit and Shared Cites ingest use this
 * after the committed JSON snapshot left the repo. Page reads stay on the
 * paginated queries in `author-repository.ts`.
 *
 * @module lib/authors/load-authors-dataset
 */
import type {
  AuthorRecord,
  AuthorsDataset,
  CitationAuthorLink,
  CitationRecord,
} from "@debate-ai/help-docs/lib/authors/types";
import { authors, citationAuthors, citations } from "@/lib/database/schema";
import { ensureAuthorTables } from "./ensure-tables";

function parseJson<T>(text: string | null | undefined, fallback: T): T {
  try {
    return text ? (JSON.parse(text) as T) : fallback;
  } catch {
    return fallback;
  }
}

type AuthorRow = typeof authors.$inferSelect;
type CitationRow = typeof citations.$inferSelect;
type LinkRow = typeof citationAuthors.$inferSelect;

function toAuthor(row: AuthorRow): AuthorRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    sortName: row.sortName,
    normalizedName: row.normalizedName,
    kind: row.kind === "institution" ? "institution" : "person",
    qualifications: row.qualifications,
    aliases: parseJson<string[]>(row.aliases, []),
    cardCount: row.cardCount,
    quoteCount: row.quoteCount,
    firstYear: row.firstYear,
    lastYear: row.lastYear,
  };
}

function toCitation(row: CitationRow, links: CitationAuthorLink[]): CitationRecord {
  return {
    id: row.id,
    collection: row.collection,
    collectionTitle: row.collectionTitle,
    pagePath: row.pagePath,
    anchor: row.anchor,
    entryNumber: row.entryNumber,
    chicago: row.chicago,
    chicagoText: row.chicagoText,
    year: row.year,
    yearNumber: row.yearNumber,
    title: row.title,
    container: row.container,
    sourceKind: row.sourceKind as CitationRecord["sourceKind"],
    url: row.url,
    summary: row.summary,
    qualification: row.qualification,
    quoteHtml: row.quoteHtml,
    quoteText: row.quoteText,
    quoteWordCount: row.quoteWordCount,
    quoteStatus: row.quoteStatus as CitationRecord["quoteStatus"],
    etAl: row.etAl === 1,
    citedIn: parseJson(row.citedIn, []),
    authors: links,
  };
}

function statsOf(authorRows: AuthorRecord[], citationRows: CitationRecord[]): AuthorsDataset["stats"] {
  return {
    authors: authorRows.length,
    persons: authorRows.filter((author) => author.kind === "person").length,
    institutions: authorRows.filter((author) => author.kind === "institution").length,
    citations: citationRows.length,
    unauthoredCitations: citationRows.filter((citation) => citation.authors.length === 0).length,
    citationsWithQuotes: citationRows.filter((citation) => citation.quoteHtml !== "").length,
    etAlCitations: citationRows.filter((citation) => citation.etAl).length,
    mergedVariants: authorRows.reduce((total, author) => total + author.aliases.length, 0),
  };
}

/**
 * Three bounded table reads (authors, citations, credits). Empty tables
 * return an empty dataset rather than throwing.
 */
export async function loadAuthorsDatasetFromDb(db: any): Promise<AuthorsDataset> {
  await ensureAuthorTables(db);
  const [authorRows, citationRows, linkRows]: [AuthorRow[], CitationRow[], LinkRow[]] = await Promise.all([
    db.select().from(authors),
    db.select().from(citations),
    db.select().from(citationAuthors),
  ]);

  const linksByCitation = new Map<string, CitationAuthorLink[]>();
  for (const link of linkRows) {
    const list = linksByCitation.get(link.citationId) ?? [];
    list.push({
      authorId: link.authorId,
      position: link.position,
      role: link.role as CitationAuthorLink["role"],
      qualification: link.qualification,
    });
    linksByCitation.set(link.citationId, list);
  }

  const authorRecords = authorRows.map(toAuthor);
  const citationRecords = citationRows.map((row) =>
    toCitation(
      row,
      (linksByCitation.get(row.id) ?? []).sort((a, b) => a.position - b.position),
    ),
  );
  const collections = [...new Set(citationRecords.map((citation) => citation.collection))];

  return {
    version: 1,
    collections,
    stats: statsOf(authorRecords, citationRecords),
    warnings: [],
    authors: authorRecords,
    citations: citationRecords,
  };
}
