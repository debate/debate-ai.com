/**
 * @fileoverview Names a user's round recordings after the rounds saved to
 * their account: a recording is filed under the round's local id, which is
 * `saved_rounds.client_id`.
 *
 * @module lib/round-recordings/titles
 */

import { and, eq, inArray } from "drizzle-orm"
import { getDBFromContext } from "@/lib/database/context"
import { savedRounds } from "@/lib/database/schema"

/** D1 binds at most 100 parameters per statement. */
const IDS_PER_QUERY = 90

/**
 * The titles of `userId`'s saved rounds among `roundIds`. Ids that aren't a
 * round of theirs (solo practice, or a round never saved to the account) are
 * left out.
 */
export async function savedRoundTitles(userId: string, roundIds: string[]): Promise<Map<string, string>> {
  const titles = new Map<string, string>()
  const ids = roundIds.filter((id) => /^\d{1,15}$/.test(id)).map(Number)
  if (ids.length === 0) return titles
  const db = await getDBFromContext()
  for (let at = 0; at < ids.length; at += IDS_PER_QUERY) {
    const rows = await db
      .select({ clientId: savedRounds.clientId, label: savedRounds.label })
      .from(savedRounds)
      .where(and(eq(savedRounds.userId, userId), inArray(savedRounds.clientId, ids.slice(at, at + IDS_PER_QUERY))))
    for (const row of rows) titles.set(String(row.clientId), row.label || "Untitled round")
  }
  return titles
}
