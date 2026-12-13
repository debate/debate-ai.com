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
 * details saved.
 *
 * Restore writes them back onto the restored document
 * (`restoreDocumentPublication`): the details always, the publisher only when
 * its page link names a publisher the restorer runs — the same rule
 * `saveFileMetadata` applies to **Edit details**.
 */
import { and, eq, inArray } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { parseFileMetadata, publisherHref, readStudents } from "@debate-ai/file-market";
import { ensurePublisherTables } from "@/lib/market/publishers";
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

/** What writing one restored document's publication details did. */
export interface PublicationRestoreOutcome {
  /** Whether a `document_metadata` row was written (never over one the document already has). */
  written: boolean;
  /** Why part (or all) of the details stayed in the file, for the restore report; absent when nothing was left out. */
  leftOut?: string;
}

/** The publisher slug in an exported page link (`/research/publishers/<slug>`), or `null`. */
export function publisherSlugFromHref(href: unknown): string | null {
  if (typeof href !== "string") return null;
  const prefix = publisherHref("");
  if (!href.startsWith(prefix)) return null;
  const encoded = href.slice(prefix.length);
  if (!encoded || encoded.includes("/")) return null;
  try {
    const slug = decodeURIComponent(encoded);
    return publisherHref(slug) === href ? slug : null;
  } catch {
    return null;
  }
}

/**
 * Writes an exported document's `publication` back onto `documentId` (a
 * document the restore just created for `userId`). The details pass the same
 * checks as **Edit details** (`parseFileMetadata`); the publisher is linked
 * only when the exported page link names a publisher `userId` runs, otherwise
 * the rest is written without it and `leftOut` says why. Nothing to carry (no
 * `publication`, or only blank details) writes no row.
 */
export async function restoreDocumentPublication(
  db: AccountDB,
  userId: string,
  documentId: number,
  publication: unknown,
  now: Date,
): Promise<PublicationRestoreOutcome> {
  if (publication === undefined || publication === null) return { written: false };
  if (typeof publication !== "object" || Array.isArray(publication)) return { written: false, leftOut: "Its publication details aren't valid; they stayed in the file." };
  const exported = publication as Record<string, unknown>;
  const parsed = parseFileMetadata({ ...exported, author: "", publisherId: null });
  if (!parsed.ok) return { written: false, leftOut: "Its publication details aren't valid; they stayed in the file." };
  const details = parsed.value;

  await ensurePublisherTables(db);
  let publisherId: string | null = null;
  let leftOut: string | undefined;
  const exportedPublisher = exported.publisher;
  if (exportedPublisher !== null && exportedPublisher !== undefined) {
    const named = typeof exportedPublisher === "object" ? (exportedPublisher as Record<string, unknown>) : {};
    const name = typeof named.name === "string" ? named.name.trim().slice(0, 80) : "";
    const slug = publisherSlugFromHref(named.href);
    const [owned] = slug
      ? await db
          .select({ id: researchPublishers.id })
          .from(researchPublishers)
          .where(and(eq(researchPublishers.slug, slug), eq(researchPublishers.ownerId, userId)))
          .limit(1)
      : [];
    if (owned) publisherId = owned.id;
    else leftOut = `Restored without its publisher${name ? `, ${name}` : ""}: you can only publish under a publisher you run. Pick one in Edit details.`;
  }

  const hasDetails =
    publisherId !== null || details.researchGroup !== "" || details.students.length > 0 || details.years !== "" || details.publishedOn !== "" || details.summary !== "";
  if (!hasDetails) return leftOut ? { written: false, leftOut } : { written: false };
  const inserted = await db
    .insert(documentMetadata)
    .values({
      documentId,
      publisherId,
      researchGroup: details.researchGroup,
      students: JSON.stringify(details.students),
      years: details.years,
      publishedOn: details.publishedOn,
      summary: details.summary,
      updatedAt: now,
    })
    // Insert-only like the rest of Restore: details already on the document stay.
    .onConflictDoNothing()
    .returning({ documentId: documentMetadata.documentId });
  const written = inserted.length > 0;
  return leftOut ? { written, leftOut } : { written };
}
