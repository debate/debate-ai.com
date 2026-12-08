/**
 * @fileoverview Maps the authors snapshot into Shared Cites (`debate_cards`)
 * rows.
 *
 * The journal References cards live in `authors-snapshot.json` (and, once
 * seeded, the `authors` / `citations` tables for `/authors`). Shared Cites
 * search only reads `debate_cards`, so each citation becomes a card with a
 * stable hashed id in the same high band caselist sync uses — never colliding
 * with Parquet dump ids. Re-ingesting the same citation upserts the same row.
 *
 * @module lib/authors/authors-to-debate-cards
 */
import type {
  AuthorRecord,
  AuthorsDataset,
  CitationRecord,
} from "@debate-ai/help-docs/lib/authors/types";
import { caselistCardId } from "@debate-ai/research-evidence/src/caselist/caselist-cards";
import type { DebateCardRecord } from "@debate-ai/research-evidence";

/** Provenance key prefix so authors-ref hashes never match caselist keys. */
export const AUTHORS_REF_ID_PREFIX = "authors-ref|";

/** `debate_cards.source_file` prefix for rows seeded from the authors snapshot. */
export const AUTHORS_REF_SOURCE_PREFIX = "authors-ref:";

/** One Shared Cites source file per References collection. */
export function authorsRefSourceFile(collection: string): string {
  return `${AUTHORS_REF_SOURCE_PREFIX}${collection}`.slice(0, 200);
}

/** Stable upsert id for one References citation. */
export function authorsCitationCardId(citationId: string): number {
  return caselistCardId(`${AUTHORS_REF_ID_PREFIX}${citationId}`);
}

/**
 * Short cite for the author filter (`Chilton 18` style): family name from
 * `sortName`, plus a two-digit year when known.
 */
export function shortCiteForAuthor(
  author: AuthorRecord | undefined,
  yearNumber: number | null,
  yearLabel: string,
): string {
  const family =
    author?.sortName?.split(",")[0]?.trim() ||
    author?.name?.trim().split(/\s+/).filter(Boolean).at(-1) ||
    "Anon";
  const year =
    typeof yearNumber === "number" && yearNumber > 0
      ? String(yearNumber).slice(-2)
      : /^\d{4}/.test(yearLabel)
        ? yearLabel.slice(2, 4)
        : "";
  return year ? `${family} ${year}` : family;
}

function authorsById(dataset: AuthorsDataset): Map<string, AuthorRecord> {
  return new Map(dataset.authors.map((author) => [author.id, author]));
}

function firstAuthor(
  citation: CitationRecord,
  byId: Map<string, AuthorRecord>,
): AuthorRecord | undefined {
  const link = citation.authors[0];
  return link ? byId.get(link.authorId) : undefined;
}

function fullciteWithUrl(citation: CitationRecord): string {
  const base = citation.chicagoText.trim() || citation.title.trim();
  const url = citation.url.trim();
  if (!url) return base;
  if (base.includes(url) || base.includes(url.replace(/^https?:\/\//, ""))) return base;
  return base ? `${base} ${url}` : url;
}

/**
 * Maps one citation into a Shared Cites ingest row, or `null` when it has no
 * searchable text (normalize would skip it anyway).
 */
export function citationToDebateCard(
  citation: CitationRecord,
  author: AuthorRecord | undefined,
): DebateCardRecord | null {
  const tag = citation.summary.trim() || citation.title.trim();
  const fulltext = citation.quoteText.trim();
  const markup = citation.quoteHtml.trim();
  if (!tag && !fulltext && !markup) return null;

  const cite = shortCiteForAuthor(author, citation.yearNumber, citation.year);
  const fullcite = fullciteWithUrl(citation);
  const body = fulltext || tag;

  return {
    id: authorsCitationCardId(citation.id),
    tag,
    cite,
    fullcite,
    summary: tag,
    spoken: "",
    fulltext: body,
    textLength: body.length,
    markup: markup || (body ? `<p>${escapeHtml(body)}</p>` : ""),
    pocket: citation.collectionTitle || citation.collection,
    hat: "",
    block: citation.title || "",
    bucketId: 0,
    duplicateCount: 0,
    side: "",
    caselistDisplayName: citation.collectionTitle || "Journal references",
    year: citation.yearNumber ?? 0,
    event: "",
    level: "",
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Every citation that can become a Shared Cites card. */
export function authorsDatasetToDebateCards(dataset: AuthorsDataset): DebateCardRecord[] {
  const byId = authorsById(dataset);
  const cards: DebateCardRecord[] = [];
  for (const citation of dataset.citations) {
    const card = citationToDebateCard(citation, firstAuthor(citation, byId));
    if (card) cards.push(card);
  }
  return cards;
}

/** Groups mapped cards by `authors-ref:<collection>` for import tallies. */
export function authorsDatasetToDebateCardBatches(
  dataset: AuthorsDataset,
): { sourceFile: string; cards: DebateCardRecord[] }[] {
  const byId = authorsById(dataset);
  const batches = new Map<string, DebateCardRecord[]>();
  for (const citation of dataset.citations) {
    const card = citationToDebateCard(citation, firstAuthor(citation, byId));
    if (!card) continue;
    const sourceFile = authorsRefSourceFile(citation.collection);
    const list = batches.get(sourceFile) ?? [];
    list.push(card);
    batches.set(sourceFile, list);
  }
  return [...batches.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([sourceFile, cards]) => ({ sourceFile, cards }));
}
