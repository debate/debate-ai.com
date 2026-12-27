import { and, eq } from "drizzle-orm"
import type { getDBFromContext } from "@/lib/database/context"
import type { savedFlows, savedRounds } from "@/lib/database/schema"
import { nextSaveStamp } from "@/lib/api/save-stamp"

/**
 * Writes a saved flow or round without ever replacing a version the caller
 * wasn't checked against.
 *
 * Reading the row, comparing its version and then writing leaves a gap: two
 * devices that save at the same moment both pass the comparison, the second
 * write replaces the first, and both are told they saved (with the same
 * `updatedAt`, so the loser's next save isn't refused either). Here the write
 * itself only applies while the row is still the version that was read. If it
 * isn't, the row is read and compared again, so the later save gets the
 * conflict it should have had.
 *
 * @module lib/api/saved-row-write
 */

/** How many times a save is tried in all when other writes keep landing first. */
export const MAX_SAVED_ROW_WRITE_ATTEMPTS = 5

export type SavedRowVersion = { label: string; updatedAt: Date }

export type SavedRowWriteResult =
  | { status: "saved"; updatedAt: Date }
  /** The account holds a version `hasConflict` refused; nothing was written. */
  | { status: "conflict"; current: SavedRowVersion }
  /** `requireExisting` was set and the row is gone; nothing was written. */
  | { status: "removed" }
  /** Other writes landed first on every attempt; nothing was written. */
  | { status: "busy" }

export async function writeSavedRow(
  db: Awaited<ReturnType<typeof getDBFromContext>>,
  table: typeof savedFlows | typeof savedRounds,
  save: {
    userId: string
    clientId: number
    label: string
    data: string
    /** Whether replacing the version saved at this time (ISO) would be a conflict. */
    hasConflict: (currentUpdatedAt: string) => boolean
    /** Only update; never create the row. */
    requireExisting: boolean
  },
): Promise<SavedRowWriteResult> {
  const { userId, clientId, label, data, hasConflict, requireExisting } = save
  const ownRow = and(eq(table.userId, userId), eq(table.clientId, clientId))

  for (let attempt = 0; attempt < MAX_SAVED_ROW_WRITE_ATTEMPTS; attempt++) {
    const [existing]: SavedRowVersion[] = await db
      .select({ label: table.label, updatedAt: table.updatedAt })
      .from(table)
      .where(ownRow)
      .limit(1)

    if (existing && hasConflict(existing.updatedAt.toISOString())) return { status: "conflict", current: existing }
    if (!existing && requireExisting) return { status: "removed" }

    const updatedAt = nextSaveStamp(existing?.updatedAt)
    const written: { clientId: number }[] = existing
      ? await db
          .update(table)
          .set({ label, data, updatedAt })
          .where(and(ownRow, eq(table.updatedAt, existing.updatedAt)))
          .returning({ clientId: table.clientId })
      : await db
          .insert(table)
          .values({ userId, clientId, label, data, createdAt: updatedAt, updatedAt })
          .onConflictDoNothing({ target: [table.userId, table.clientId] })
          .returning({ clientId: table.clientId })
    if (written.length > 0) return { status: "saved", updatedAt }
  }

  return { status: "busy" }
}
