import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import { MAX_ITEMS, MAX_QUERY_LENGTH } from "@/lib/saved-data/saved-data-items"
import { exportOwnSqlToolItem, findSqlTool, listOwnSqlToolItemsPage } from "@/lib/saved-data/saved-sql-tool-items"
import { exportOwnTopicNote, listOwnTopicNotesPage, TOPIC_NOTES_KEY } from "@/lib/saved-data/saved-topic-notes"
import { exportOwnRebuttalDrill, listOwnRebuttalDrillsPage, REBUTTAL_DRILLS_KEY } from "@/lib/saved-data/saved-rebuttal-drills"
import { exportOwnGroupLesson, GROUP_LESSONS_KEY, listOwnGroupLessonsPage } from "@/lib/saved-data/saved-group-lessons"

/** Longest text id accepted by `?id=` for topic-board notes, rebuttal drills and Group Lessons sessions (theirs are UUIDs). */
const MAX_TEXT_ID_LENGTH = 64

/**
 * More saved work tables keyed by a text id rather than a numeric row id,
 * each read by its own module instead of `saved-sql-tool-items.ts`.
 */
const TEXT_ID_TABLES = {
  [TOPIC_NOTES_KEY]: { list: listOwnTopicNotesPage, exportOne: exportOwnTopicNote },
  [REBUTTAL_DRILLS_KEY]: { list: listOwnRebuttalDrillsPage, exportOne: exportOwnRebuttalDrill },
  [GROUP_LESSONS_KEY]: { list: listOwnGroupLessonsPage, exportOne: exportOwnGroupLesson },
} as const

/**
 * GET — titles of the signed-in user's rows of one "More saved work" table
 *       (`SAVED_SQL_TOOLS`: roundPairings, quickCards, learnDecks…), newest
 *       first, no content. Same shape and query params as
 *       `/api/settings/saved-data/[kind]`: `{ items, hasMore, deletable: false }`.
 *     ?offset=<n>&limit=<n> — page through them.
 *     ?q=<text> — only rows whose title contains it (case-insensitive).
 *     ?id=<n> — instead downloads that one row as JSON, in the shape of
 *       Export all's `moreSavedWork`; 404 if it isn't theirs.
 * `topicNotes` (topic-board notes, `saved-topic-notes.ts`) and `rebuttalDrills`
 * (Rebuttal Playlists drills the caller started or joined,
 * `saved-rebuttal-drills.ts`) and `groupLessons` (Group Lessons sessions the
 * caller hosts or joined, `saved-group-lessons.ts`) are served here too; their ids are the rows' own
 * text ids, so `?id=` takes that string.
 * 404 for a key that isn't a More saved work table. There is no DELETE: these
 * rows are removed in the tool that made them (see `saved-sql-tool-items.ts`).
 */
export const GET = withRouteErrors("GET /api/settings/saved-data/more/[key]", async (req: NextRequest, { params }: { params: Promise<{ key: string }> }) => {
  const { key } = await params
  const textIdTable = Object.hasOwn(TEXT_ID_TABLES, key) ? TEXT_ID_TABLES[key as keyof typeof TEXT_ID_TABLES] : null
  if (!textIdTable && !findSqlTool(key)) return NextResponse.json({ error: "Unknown kind of saved work." }, { status: 404 })
  const userId = await getUserIdOrUnavailable()
  if (!userId) return NextResponse.json({ error: "Sign in to see what is saved to your account." }, { status: 401 })
  const db = await getDBFromContext()
  const rawId = req.nextUrl.searchParams.get("id")
  if (rawId !== null && textIdTable) {
    const id = rawId.trim()
    if (!id || id.length > MAX_TEXT_ID_LENGTH) return NextResponse.json({ error: "Invalid id." }, { status: 400 })
    const file = await textIdTable.exportOne(db, userId, id)
    if (!file) return NextResponse.json({ error: "Saved item not found." }, { status: 404 })
    return new NextResponse(file.body, {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${file.filename}"` },
    })
  }
  if (rawId !== null) {
    const id = Number(rawId)
    if (!Number.isInteger(id)) return NextResponse.json({ error: "Invalid id." }, { status: 400 })
    const file = await exportOwnSqlToolItem(db, userId, key, id)
    if (!file) return NextResponse.json({ error: "Saved item not found." }, { status: 404 })
    return new NextResponse(file.body, {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${file.filename}"` },
    })
  }
  const offset = Number(req.nextUrl.searchParams.get("offset") ?? 0)
  const limit = Number(req.nextUrl.searchParams.get("limit") ?? MAX_ITEMS)
  if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > MAX_ITEMS) {
    return NextResponse.json({ error: "Invalid offset or limit." }, { status: 400 })
  }
  const query = (req.nextUrl.searchParams.get("q") ?? "").trim()
  if (query.length > MAX_QUERY_LENGTH) {
    return NextResponse.json({ error: `Search is limited to ${MAX_QUERY_LENGTH} characters.` }, { status: 400 })
  }
  if (textIdTable) return NextResponse.json(await textIdTable.list(db, userId, limit, offset, query))
  return NextResponse.json(await listOwnSqlToolItemsPage(db, userId, key, limit, offset, query))
})
