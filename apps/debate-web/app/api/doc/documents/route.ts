import { NextRequest, NextResponse } from "next/server"
import { desc, eq, isNull } from "drizzle-orm"
import { getDBFromContext } from "@/lib/database/context"
import { documents } from "@/lib/database/schema"
import { getSessionOrUnavailable, getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import { withD1Timeout } from "@/lib/database/d1-retry"
import { normalizeFormat } from "@debate-ai/reason-docs/lib/debate-editor/format"
import { ensureDocumentColumns, fileStatColumns } from "@/lib/file-stats/columns"
import { MY_FILES_INDEX_MAX_ROWS } from "@debate-ai/reason-docs/lib/my-files/file-index"
import { checkDocumentParent, parseDocumentPatch } from "@debate-ai/reason-docs/lib/reason-docs/doc-parent"
import { loadDocumentTreeRow } from "@/lib/api/document-tree"

/**
 * REASON editor document collection. GET lists documents for the current
 * user (or anonymous/local documents when signed out). POST creates one —
 * either a blank document (HTML) or an uploaded file the sidebar has already
 * converted to Debate Editor's native `.cmir` (`format: "cmir"`).
 * A caller saving account data into a new file (Practice vs AI's **Open as
 * doc**) sends `requireAccount: true`, which answers 401 when signed out
 * instead of creating a shared anonymous row.
 * POST looks the caller up with `getSessionOrUnavailable`: with `getSession`,
 * a failed lookup read as signed out and a signed-in user's new file (or
 * upload) was created as an anonymous row — out of their account and in the
 * list every signed-out visitor sees. It answers `503 busy` instead.
 * Ported from quick search's /api/doc/documents, adapted to debate-ai.com's
 * D1 binding and auth session helpers.
 *
 * Every file row also carries its author and size stats (quotes, blocks,
 * pages, characters — `lib/file-stats/columns.ts`), counted here on create
 * and by `[id]` on every content save.
 */

export const GET = withRouteErrors("GET /api/doc/documents", async (_req: NextRequest) => {
  const db = await getDBFromContext()
  // Not `getUserId`: a failed session lookup reads as signed out there, which
  // would hand a signed-in user the anonymous documents instead of their own.
  // Failing it is a 503 the sidebar retries (withRouteErrors).
  const userId = await getUserIdOrUnavailable()
  // Columns are added by deploy migrations / POST. A live PRAGMA on this
  // list showed up in D1 insights and is skipped here; a missing column
  // still answers the schema-drift 503 from `withRouteErrors`.

  // Metadata only — never `content`. The signed-out set is every row with
  // `user_id` null, and selecting those bodies exceeded D1's 50 MB response
  // limit (`GET /api/doc/documents` 500 on d-ebate-app). Opening a file loads
  // its body from `GET /api/doc/documents/[id]`. Rows are marked `indexOnly`
  // so a client does not treat empty `content` as a loaded file and save
  // over it. A slow D1 still answers `503 busy` past the budget below.
  // Timeout only: retrying an overloaded list adds to the compute window.
  const rows: Array<{
    id: number
    title: string
    format: string
    userId: string | null
    parentId: number | null
    isFolder: boolean
    previousSlug: string | null
    author: string | null
    quoteCount: number | null
    blockCount: number | null
    pageCount: number | null
    charCount: number | null
    createdAt: Date | string | number
    updatedAt: Date | string | number
  }> = await withD1Timeout(
    db
      .select({
        id: documents.id,
        title: documents.title,
        format: documents.format,
        userId: documents.userId,
        parentId: documents.parentId,
        isFolder: documents.isFolder,
        previousSlug: documents.previousSlug,
        author: documents.author,
        quoteCount: documents.quoteCount,
        blockCount: documents.blockCount,
        pageCount: documents.pageCount,
        charCount: documents.charCount,
        createdAt: documents.createdAt,
        updatedAt: documents.updatedAt,
      })
      .from(documents)
      .where(userId ? eq(documents.userId, userId) : isNull(documents.userId))
      .orderBy(desc(documents.updatedAt))
      // The signed-out set is every anonymous row. Unbounded, that list
      // returned ~5 000 rows per request (D1 insights: 910 k rows returned,
      // 1.2 s total) and held the database for seconds.
      .limit(MY_FILES_INDEX_MAX_ROWS),
    10_000,
    "my files list",
  )

  return NextResponse.json(rows.map((row) => ({ ...row, content: "", indexOnly: true as const })))
})

export const POST = withRouteErrors("POST /api/doc/documents", async (req: NextRequest) => {
  const db = await getDBFromContext()
  const session = await getSessionOrUnavailable()
  const userId = session?.user?.id ?? null
  await ensureDocumentColumns(db)

  let body: {
    title?: string
    content?: string
    format?: string
    parentId?: number | null
    isFolder?: boolean
    /** The original author, when the file is a copy of someone else's (a
     *  Topic Starter saved to My Files). Defaults to the signed-in user. */
    author?: string | null
    /** Answer 401 rather than create an anonymous (`userId` null) row when
     *  the session is gone — for content that must only land in an account. */
    requireAccount?: boolean
  }
  try {
    body = await req.json()
  } catch {
    body = {}
  }
  if (body?.requireAccount === true && !userId) {
    return NextResponse.json({ error: "Sign in to save this to your files." }, { status: 401 })
  }

  // The same type checks as a PUT (a non-string title used to throw on
  // `.trim()` and answer a bodiless 500).
  const parsed = parseDocumentPatch(body)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const parentId = parsed.patch.parentId ?? null
  const check = await checkDocumentParent({ parentId, ownerId: userId }, (rowId) => loadDocumentTreeRow(db, rowId))
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 })

  const isFolder = body.isFolder === true
  const format = normalizeFormat(body.format)
  const content = parsed.patch.content ?? ""
  const author = (typeof body.author === "string" && body.author.trim().slice(0, 200)) || session?.user?.name || null
  const [created] = await db
    .insert(documents)
    .values({
      title: parsed.patch.title?.trim() || (isFolder ? "New Folder" : "Untitled"),
      content,
      // Narrowed rather than trusted: an unrecognized value would make the
      // row unreadable, since `format` is what tells a reader whether to
      // gunzip the column or hand it to the editor as markup.
      format,
      userId,
      parentId,
      isFolder,
      author: isFolder ? null : author,
      ...(isFolder ? {} : await fileStatColumns(content, format)),
    })
    .returning()

  return NextResponse.json(created, { status: 201 })
})
