import { and, eq } from "drizzle-orm"
import type { getDBFromContext } from "@/lib/database/context"
import { documents } from "@/lib/database/schema"
import { nextSaveStamp } from "@/lib/api/save-stamp"
import { otherVersionTitle, replacesUnseenContent } from "@debate-ai/reason-docs/lib/reason-docs/content-version"

/**
 * Writes a REASON file's new text without losing text the saving device never
 * had.
 *
 * When the row holds a version that isn't one the save was based on, that
 * version is first kept as a file of its own beside this one ("<title> (other
 * version)"), then the save goes through. The person typing isn't interrupted
 * and neither text is lost.
 *
 * The write only applies while the row is still the version that was read, so
 * two devices saving at the same moment can't both miss each other.
 *
 * @module lib/api/document-content-write
 */

/** How many times a save is tried in all when other writes keep landing first. */
export const MAX_DOCUMENT_WRITE_ATTEMPTS = 5

export type DocumentRow = typeof documents.$inferSelect
type DocumentUpdate = Partial<typeof documents.$inferInsert>

export type DocumentContentWriteResult =
  | { status: "saved"; updated: DocumentRow; otherVersion: DocumentRow | null }
  /** The row was deleted before the write landed; nothing was written. */
  | { status: "removed" }
  /** Other writes landed first on every attempt; nothing was written. */
  | { status: "busy" }

export async function writeDocumentContent(
  db: Awaited<ReturnType<typeof getDBFromContext>>,
  doc: DocumentRow,
  update: DocumentUpdate & { content: string },
  baseVersions: readonly string[],
): Promise<DocumentContentWriteResult> {
  let current: DocumentRow | undefined = doc

  for (let attempt = 0; attempt < MAX_DOCUMENT_WRITE_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      ;[current] = await db.select().from(documents).where(eq(documents.id, doc.id)).limit(1)
    }
    if (!current) return { status: "removed" }

    // Kept before the write, so a failure in between leaves an extra file
    // rather than a missing one.
    const otherVersion = replacesUnseenContent(current.content, update.content, baseVersions)
      ? await keepOtherVersion(db, current)
      : null

    // If this throws, the write may still have landed (a lost answer), so the
    // copy is left in place.
    const [updated]: DocumentRow[] = await db
      .update(documents)
      .set({ ...update, updatedAt: nextSaveStamp(current.updatedAt) })
      .where(and(eq(documents.id, doc.id), eq(documents.updatedAt, current.updatedAt)))
      .returning()
    if (updated) return { status: "saved", updated, otherVersion }
    // Nothing was replaced; the next attempt decides again from the new row.
    if (otherVersion) await db.delete(documents).where(eq(documents.id, otherVersion.id))
  }

  return { status: "busy" }
}

/** Files `row`'s text as a new file in the same folder, dated when it was saved. */
async function keepOtherVersion(
  db: Awaited<ReturnType<typeof getDBFromContext>>,
  row: DocumentRow,
): Promise<DocumentRow> {
  const { id: _id, createdAt: _createdAt, previousSlug: _previousSlug, ...fields } = row
  const [copy] = await db
    .insert(documents)
    .values({ ...fields, title: otherVersionTitle(row.title) })
    .returning()
  return copy as DocumentRow
}
