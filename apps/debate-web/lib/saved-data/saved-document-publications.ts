/**
 * @fileoverview The publication details (`document_metadata`) of the caller's
 * own documents, for the documents download.
 *
 * A file's details are what its sidebar note and metadata dialog already show
 * the owner: the publisher it is published under (name and page link, never
 * the publisher's id or owner), the research group, the student authors, the
 * seasons it covers, its publication date and summary. They are read only for
 * documents the caller owns, by id, so another account's details never land
 * in the file. `document_metadata` and `research_publishers` are created on
 * first use (`ensurePublisherTables`), so a database without them reads as no
 * details saved. Restore leaves them in the file: re-publishing needs a
 * publisher the restorer runs, which `saveFileMetadata` checks.
 */
import { and, eq, inArray } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { publisherHref, readStudents } from "@debate-ai/file-market";
import { documentMetadata, documents, researchPublishers } from "../database/schema";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** One document's publication details as the documents download carries them. */
export interface DocumentPublicationExport {
  /** The publisher it is published under, as its page shows it; `null` when none (or it was deleted). */
  publisher: { name: string; href: string } | null;
  researchGroup: string;
  students: string[];
  years: string;
  /** `YYYY-MM-DD`, or `""` when not set. */
  publishedOn: string;
  summary: string;
  updatedAt: string | null;
}

/** Whether `error` says a publication table hasn't been created on this database yet. */
export function isMissingPublicationTable(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && /no such table:?\s*"?(document_metadata|research_publishers)\b/i.test(message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** Whether a details row says anything worth carrying (an all-blank row is left out). */
export function hasPublicationDetails(publication: DocumentPublicationExport): boolean {
  return (
    publication.publisher !== null ||
    publication.researchGroup !== "" ||
    publication.students.length > 0 ||
    publication.years !== "" ||
    publication.publishedOn !== "" ||
    publication.summary !== ""
  );
}

const iso = (value: unknown): string | null => (value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString() : null);

/**
 * The publication details of the documents in `documentIds` that `userId`
 * owns, keyed by document id. Ids the caller doesn't own, documents with no
 * (or only blank) details, and a database without the tables all read as
 * absent.
 */
export async function readOwnDocumentPublications(db: AccountDB, userId: string, documentIds: readonly number[]): Promise<Map<number, DocumentPublicationExport>> {
  const found = new Map<number, DocumentPublicationExport>();
  if (documentIds.length === 0) return found;
  let rows: Array<{
    documentId: number;
    publisherName: string | null;
    publisherSlug: string | null;
    researchGroup: string;
    students: string;
    years: string;
    publishedOn: string;
    summary: string;
    updatedAt: Date | null;
  }>;
  try {
    rows = await db
      .select({
        documentId: documentMetadata.documentId,
        publisherName: researchPublishers.name,
        publisherSlug: researchPublishers.slug,
        researchGroup: documentMetadata.researchGroup,
        students: documentMetadata.students,
        years: documentMetadata.years,
        publishedOn: documentMetadata.publishedOn,
        summary: documentMetadata.summary,
        updatedAt: documentMetadata.updatedAt,
      })
      .from(documentMetadata)
      .innerJoin(documents, eq(documents.id, documentMetadata.documentId))
      .leftJoin(researchPublishers, eq(researchPublishers.id, documentMetadata.publisherId))
      .where(and(eq(documents.userId, userId), inArray(documentMetadata.documentId, [...documentIds])));
  } catch (error) {
    if (isMissingPublicationTable(error)) return found;
    throw error;
  }
  for (const row of rows) {
    const publication: DocumentPublicationExport = {
      publisher: row.publisherName !== null && row.publisherSlug !== null ? { name: row.publisherName, href: publisherHref(row.publisherSlug) } : null,
      researchGroup: row.researchGroup,
      students: readStudents(row.students),
      years: row.years,
      publishedOn: row.publishedOn,
      summary: row.summary,
      updatedAt: iso(row.updatedAt),
    };
    if (hasPublicationDetails(publication)) found.set(row.documentId, publication);
  }
  return found;
}
