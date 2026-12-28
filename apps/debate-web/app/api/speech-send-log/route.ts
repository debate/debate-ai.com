import { NextRequest, NextResponse } from "next/server"
import { parseSavedRows } from "@/lib/api/saved-rows"
import { asc, eq } from "drizzle-orm"
import { getDBFromContext } from "@/lib/database/context"
import { savedSpeechSendLog } from "@/lib/database/schema"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"

/**
 * Account-linked Speech Documents send-log sync (see `schema.ts`'s
 * `savedSpeechSendLog` comment). One row per generated
 * `SpeechSendLogEntry`, keyed by its own generated `id`. Same account-only
 * shape as `/api/judge-decisions` — no anonymous/signed-out mode, 401
 * without a session — since a synced entry only exists once explicitly
 * sent to the speech doc.
 *
 * GET — every one of the current user's synced entries, in full
 *   (`SpeechSendLogEntry[]`), oldest first (mirrors the local store's own
 *   insertion order) so `useSpeechSendLogSync`'s merge and
 *   `SpeechSendLogPanel` can both use this one call directly.
 *
 *   The `X-Account-Id` header names the account the list belongs to, so the
 *   merge can keep its record of what the account held per account. It is left
 *   out when a stored row couldn't be read: the merge would take the missing
 *   entry for one removed on another device and drop its good local copy.
 */

export const GET = withRouteErrors("GET /api/speech-send-log", async (_req: NextRequest) => {
  const userId = await getUserIdOrUnavailable()
  if (!userId) {
    return NextResponse.json({ error: "Sign in to view your synced speech-document history." }, { status: 401 })
  }

  const db = await getDBFromContext()
  const rows = await db
    .select({ data: savedSpeechSendLog.data })
    .from(savedSpeechSendLog)
    .where(eq(savedSpeechSendLog.userId, userId))
    .orderBy(asc(savedSpeechSendLog.createdAt))

  const entries = parseSavedRows(rows)
  return NextResponse.json(entries, {
    headers: entries.length === rows.length ? { "X-Account-Id": userId } : undefined,
  })
})
