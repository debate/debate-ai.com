import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import { exportOwnOnlineDebate, listOwnOnlineDebatesPage, ONLINE_DEBATES_KEY } from "@/lib/saved-data/saved-online-debates"
import { deleteOwnSavedItem, exportOwnSavedItem, MAX_ITEMS, MAX_QUERY_LENGTH, isDeletableItemKind, isItemKind, listOwnSavedItemsPage } from "@/lib/saved-data/saved-data-items"

/**
 * GET    — titles of the signed-in user's saved docs / flows / rounds /
 *          practiceRounds / wordCountRounds / drills / judgeDecisions / speeches,
 *          newest first (no content).
 *        ?offset=<n>&limit=<n> — page through them; the response carries `hasMore`.
 *        ?q=<text> — only rows whose title contains every word of it, in any order (case-insensitive); combines with offset/limit.
 *        ?id=<n> — instead downloads that one row's full content as JSON; 404 if it isn't theirs.
 * DELETE ?id=<n> — removes one of the caller's own rows; 404 if it isn't theirs,
 *          405 for kinds Settings can't delete (wordCountRounds, drills,
 *          judgeDecisions, speeches — see `DELETABLE_ITEM_KINDS`).
 * `onlineDebates` (Online Challenges rounds the caller sent or was challenged
 * into, `saved-online-debates.ts`) is served here too: same list shape and
 * params, but `?id=` takes the challenge's own text id, and DELETE is a 405
 * (challenges are cancelled, declined or conceded on the board).
 */

/** Longest challenge id accepted by `?id=` for online debates (theirs are UUIDs). */
const MAX_TEXT_ID_LENGTH = 64
export const GET = withRouteErrors("GET /api/settings/saved-data/[kind]", async (req: NextRequest, { params }: { params: Promise<{ kind: string }> }) => {
  const { kind } = await params
  const online = kind === ONLINE_DEBATES_KEY
  if (!online && !isItemKind(kind)) return NextResponse.json({ error: "Unknown kind." }, { status: 404 })
  const userId = await getUserIdOrUnavailable()
  if (!userId) return NextResponse.json({ error: "Sign in to see what is saved to your account." }, { status: 401 })
  const db = await getDBFromContext()
  const rawId = req.nextUrl.searchParams.get("id")
  if (rawId !== null && online) {
    const id = rawId.trim()
    if (!id || id.length > MAX_TEXT_ID_LENGTH) return NextResponse.json({ error: "Invalid id." }, { status: 400 })
    const file = await exportOwnOnlineDebate(db, userId, id)
    if (!file) return NextResponse.json({ error: "Saved item not found." }, { status: 404 })
    return new NextResponse(file.body, {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${file.filename}"` },
    })
  }
  if (rawId !== null && isItemKind(kind)) {
    const id = Number(rawId)
    if (!Number.isInteger(id)) return NextResponse.json({ error: "Invalid id." }, { status: 400 })
    const file = await exportOwnSavedItem(db, userId, kind, id)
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
  if (!isItemKind(kind)) return NextResponse.json(await listOwnOnlineDebatesPage(db, userId, limit, offset, query))
  return NextResponse.json(await listOwnSavedItemsPage(db, userId, kind, limit, offset, query))
})

export const DELETE = withRouteErrors("DELETE /api/settings/saved-data/[kind]", async (req: NextRequest, { params }: { params: Promise<{ kind: string }> }) => {
  const { kind } = await params
  if (kind === ONLINE_DEBATES_KEY) {
    return NextResponse.json({ error: "Cancel, decline or concede online debates on the challenges board." }, { status: 405, headers: { Allow: "GET" } })
  }
  if (!isItemKind(kind)) return NextResponse.json({ error: "Unknown kind." }, { status: 404 })
  if (!isDeletableItemKind(kind)) {
    return NextResponse.json({ error: "Remove these from the tool that made them." }, { status: 405, headers: { Allow: "GET" } })
  }
  const id = Number(req.nextUrl.searchParams.get("id"))
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Invalid id." }, { status: 400 })
  const userId = await getUserIdOrUnavailable()
  if (!userId) return NextResponse.json({ error: "Sign in to manage your saved data." }, { status: 401 })
  const db = await getDBFromContext()
  if (!(await deleteOwnSavedItem(db, userId, kind, id))) {
    return NextResponse.json({ error: "Saved item not found." }, { status: 404 })
  }
  return NextResponse.json({ ok: true })
})
