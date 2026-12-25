import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { getSessionOrUnavailable, getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import { loadOwnSavedData } from "@/lib/saved-data/saved-data"
import { EXPORT_MAX_ITEMS, exportAllOwnSavedData, exportOwnPracticeDebates, exportOwnSavedKind, exportOwnSqlTool, exportOwnToolBundle, isItemKind, PRACTICE_DEBATES_EXPORT } from "@/lib/saved-data/saved-data-items"
import { MAX_RESTORE_FILE_CHARS, parseRestoreFile, restoreOwnSavedData } from "@/lib/saved-data/saved-data-restore"
import { exportOwnSettingsFile } from "@/lib/saved-data/saved-data-settings"
import { exportOwnPredictions } from "@/lib/saved-data/saved-predictions"
import { exportOwnNotifications } from "@/lib/saved-data/saved-notifications"
import { exportOwnContacts } from "@/lib/saved-data/saved-contacts"
import { exportOwnFileMarket } from "@/lib/saved-data/saved-file-market"

/**
 * GET — per-kind counts of the signed-in user's work saved in SQL (documents,
 * flows, rounds, debates…). Counts only, never content. Requires a session,
 * like the rest of `/api/settings`.
 *     ?export=all — instead downloads every saved item with its content as one JSON file.
 *     The archive also carries the caller's synced tool data (`toolRecords`).
 *     ?export=tool&collection=<key> — downloads one tool's synced data, in the
 *     same shape (only that collection), so Restore reads it back. Repeat
 *     `collection` for a tool that owns several (one file, one list each);
 *     `&name=<tool>` names the file. 400 when any key is not a synced tool
 *     collection. A tool page's header links here (`ToolDataDownloadLink`).
 *     A tool that also keeps SQL rows adds repeated `kind=<kind>` (`ITEM_KINDS`)
 *     and `table=<key>` (`SAVED_SQL_TOOLS`): one file with Export all's
 *     `toolRecords`, kind lists and `moreSavedWork` parts for just those keys
 *     (`exportOwnToolBundle`, `TOOL_SQL_BUNDLE_KEYS` in `debate-webview`).
 *     400 when any kind or table is unknown.
 *     ?export=kind&kind=<kind> — downloads every item of one work kind
 *     (`ITEM_KINDS`: word-count rounds, sent speeches…), only the caller's,
 *     in Export all's shape with just that list, so Restore reads it back.
 *     400 for an unknown kind. The Word Count and Speech Documents headers
 *     link here (`TOOL_KIND_EXPORT_KEYS`).
 *     ?export=sql&key=<key> — downloads one "More saved work" table
 *     (`SAVED_SQL_TOOLS`: briefings, flashcard decks…), only the caller's rows,
 *     in the shape of Export all's `moreSavedWork`. 400 for an unknown key.
 *     Restore reads back the briefings, strategies, outcome charts, quick
 *     cards, flashcard decks, flashcards and opponent personas (always as
 *     private, never shared) in it.
 *     ?export=settings — downloads only the caller's account settings, as
 *     `{ exportedAt, settings }` (Export all's `settings` object), so Restore
 *     reads them back. `settings` is `{}` when none are saved.
 *     ?export=predictions — downloads the caller's Prediction Markets wallet and
 *     bets (`{ exportedAt, predictions: { wallet, bets }, truncated, limitPerKind }`,
 *     Export all's `predictions` part). The Prediction Markets header links
 *     here (`TOOL_EXPORT_MODES`). Restore never writes these back.
 *     ?export=notifications — downloads the caller's account notifications
 *     (`{ exportedAt, notifications: [...], truncated, limitPerKind }`, Export
 *     all's `notifications` list, oldest first). The Notifications header links
 *     here (`TOOL_EXPORT_MODES`). Restore never writes these back.
 *     ?export=contacts — downloads the caller's contacts, pending requests,
 *     blocked accounts and contact groups (`{ exportedAt, contacts: { contacts,
 *     requests, blocked, groups }, truncated, limitPerKind }`, Export all's
 *     `contacts` part; other accounts by name and email only). The Contacts
 *     header links here (`TOOL_EXPORT_MODES`). Restore never writes these back.
 *     ?export=fileMarket — downloads the caller's file market wallet, its
 *     ledger, the files they list, the files they bought, the research
 *     publishers they run, their publisher subscriptions and their referral
 *     program (`{ exportedAt, fileMarket: { wallet, transactions, listings,
 *     purchases, publishers, subscriptions, referral }, truncated,
 *     limitPerKind }`, Export all's `fileMarket` part; never buyers,
 *     subscribers, referred friends, ids or file contents). The File market header links here
 *     (`TOOL_EXPORT_MODES`). Restore never writes these back.
 *     ?export=practiceDebates — downloads everything Practice Debates keeps:
 *     drill sets, online debates (the caller's seat), topic-board notes, topic
 *     sign-ups and squads, rebuttal drills, the Practice Partners profile and challenges (as the
 *     board shows them) and the Judge Pool listing, in Export all's shape with only those parts
 *     (`exportOwnPracticeDebates`). `TOOL_EXPORT_MODES` in `debate-webview` still
 *     maps `/practice/debates` here; the page itself no longer mounts that
 *     Download. Restore brings the drill sets back and skips the rest.
 * POST — restores documents, flows, rounds, practice debates vs AI, word-count
 *     rounds, drill sets, judge decisions, sent speeches, tool data and the
 *     restorable "More saved work" tables (`RESTORABLE_SQL_TOOLS`) from an
 *     export file (the body is the file's JSON, single item or "Export all"),
 *     and fills in the account settings ("Export all"'s `settings`) the
 *     account has no value for. Only adds; items and settings still in the
 *     account are skipped. Answers
 *     `{ restored, restoredToolRecords, restoredMoreSavedWork, restoredSettings, skipped }`.
 */
export const GET = withRouteErrors("GET /api/settings/saved-data", async (req: NextRequest) => {
  const userId = await getUserIdOrUnavailable()
  if (!userId) {
    return NextResponse.json({ error: "Sign in to see what is saved to your account." }, { status: 401 })
  }
  const db = await getDBFromContext()
  if (req.nextUrl.searchParams.get("export") === "all") {
    const file = await exportAllOwnSavedData(db, userId)
    return new NextResponse(file.body, {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${file.filename}"` },
    })
  }
  if (req.nextUrl.searchParams.get("export") === "tool") {
    const params = req.nextUrl.searchParams
    const file = await exportOwnToolBundle(
      db,
      userId,
      { collections: params.getAll("collection"), kinds: params.getAll("kind"), tables: params.getAll("table") },
      undefined,
      params.get("name") ?? undefined,
    )
    if (!file) return NextResponse.json({ error: "That isn't a tool that saves to your account." }, { status: 400 })
    return new NextResponse(file.body, {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${file.filename}"` },
    })
  }
  if (req.nextUrl.searchParams.get("export") === "kind") {
    const kind = req.nextUrl.searchParams.get("kind") ?? ""
    if (!isItemKind(kind)) return NextResponse.json({ error: "That isn't a kind of saved work in your account." }, { status: 400 })
    const file = await exportOwnSavedKind(db, userId, kind)
    return new NextResponse(file.body, {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${file.filename}"` },
    })
  }
  if (req.nextUrl.searchParams.get("export") === "sql") {
    const file = await exportOwnSqlTool(db, userId, req.nextUrl.searchParams.get("key") ?? "")
    if (!file) return NextResponse.json({ error: "That isn't a kind of saved work in your account." }, { status: 400 })
    return new NextResponse(file.body, {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${file.filename}"` },
    })
  }
  if (req.nextUrl.searchParams.get("export") === "predictions") {
    const file = await exportOwnPredictions(db, userId, new Date(), EXPORT_MAX_ITEMS)
    return new NextResponse(file.body, {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${file.filename}"` },
    })
  }
  if (req.nextUrl.searchParams.get("export") === "notifications") {
    const file = await exportOwnNotifications(db, userId, new Date(), EXPORT_MAX_ITEMS)
    return new NextResponse(file.body, {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${file.filename}"` },
    })
  }
  if (req.nextUrl.searchParams.get("export") === "contacts") {
    const file = await exportOwnContacts(db, userId, new Date(), EXPORT_MAX_ITEMS)
    return new NextResponse(file.body, {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${file.filename}"` },
    })
  }
  if (req.nextUrl.searchParams.get("export") === "fileMarket") {
    const file = await exportOwnFileMarket(db, userId, new Date(), EXPORT_MAX_ITEMS)
    return new NextResponse(file.body, {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${file.filename}"` },
    })
  }
  if (req.nextUrl.searchParams.get("export") === PRACTICE_DEBATES_EXPORT) {
    const file = await exportOwnPracticeDebates(db, userId)
    return new NextResponse(file.body, {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${file.filename}"` },
    })
  }
  if (req.nextUrl.searchParams.get("export") === "settings") {
    const file = await exportOwnSettingsFile(db, userId)
    return new NextResponse(file.body, {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${file.filename}"` },
    })
  }
  return NextResponse.json(await loadOwnSavedData(db, userId))
})

export const POST = withRouteErrors("POST /api/settings/saved-data", async (req: NextRequest) => {
  const session = await getSessionOrUnavailable()
  const userId = session?.user?.id
  if (!userId) {
    return NextResponse.json({ error: "Sign in to restore saved data to your account." }, { status: 401 })
  }
  const text = await req.text()
  if (text.length > MAX_RESTORE_FILE_CHARS) {
    return NextResponse.json({ error: "This export file is too large to restore at once." }, { status: 413 })
  }
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return NextResponse.json({ error: "This file isn't valid JSON." }, { status: 400 })
  }
  const parsed = parseRestoreFile(value)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const db = await getDBFromContext()
  return NextResponse.json(
    await restoreOwnSavedData(db, userId, parsed.entries, {
      author: session?.user?.name || null,
      email: session?.user?.email || "",
      toolRecords: parsed.toolRecords,
      moreSavedWork: parsed.moreSavedWork,
      settings: parsed.settings,
    }),
  )
})
