import { NextRequest, NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { getDBFromContext } from "@/lib/database/context"
import { documents } from "@/lib/database/schema"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { busyResponse, withRouteErrors } from "@/lib/api/route-errors"
import { writeDocumentContent } from "@/lib/api/document-content-write"
import { nextSaveStamp } from "@/lib/api/save-stamp"
import { slugifySegment } from "@debate-ai/reason-docs/lib/reason-docs/doc-path"
import type { FileStats } from "@debate-ai/reason-docs/lib/file-stats/file-stats"
import { ensureDocumentColumns, fileStatColumns } from "@/lib/file-stats/columns"
import { readBaseVersions } from "@debate-ai/reason-docs/lib/reason-docs/content-version"
import { checkDocumentParent, parseDocumentPatch } from "@debate-ai/reason-docs/lib/reason-docs/doc-parent"
import { loadDocumentTreeRow } from "@/lib/api/document-tree"

/**
 * REASON editor single-document CRUD. Ported from quick search's
 * /api/doc/documents/[id], adapted to debate-ai.com's D1 binding and auth.
 * A PUT that changes the content recounts the file's size stats (quotes,
 * blocks, pages, characters) in the same write.
 *
 * A PUT that moves the file (`parentId`) is checked first
 * (`checkDocumentParent`): the new parent must be one of the owner's own
 * folders and not the file itself or one of its sub-folders, or the file
 * would drop out of the sidebar's tree. Such a move answers 400 and nothing
 * is written. Field types are checked too (`parseDocumentPatch`).
 *
 * A PUT may say which text its edit started from (`baseVersions`). When the
 * account's file holds something else (edited on another device), that text is
 * kept as a second file and the answer carries it as `otherVersion`, flagged by
 * the `x-other-version` header (`lib/api/document-content-write.ts`). Files
 * with no owner are left out: they share one list with every signed-out reader.
 *
 * The caller is looked up with `getUserIdOrUnavailable`, never `getUserId`:
 * a failed session lookup would otherwise read as signed out, and the owner
 * would get 403 on their own file — which the sidebar's save queue treats as
 * a refusal and drops the edit for good (`save-queue.ts#isRefusal`). A failed
 * lookup, or a D1 fault, answers `503 busy` instead (`withRouteErrors`), and
 * the queue keeps the edit and retries.
 */

/** The `[id]` segment as a row id, or null when it isn't one. */
function parseDocumentId(raw: string): number | null {
  const id = Number(raw)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

async function loadOwned(id: number, userId: string | null) {
  const db = await getDBFromContext()
  await ensureDocumentColumns(db)
  const [doc] = await db.select().from(documents).where(eq(documents.id, id)).limit(1)
  if (!doc) return { db, doc: null, forbidden: false }
  if (doc.userId && doc.userId !== userId) return { db, doc, forbidden: true }
  return { db, doc, forbidden: false }
}

type Params = { params: Promise<{ id: string }> }

export const GET = withRouteErrors("GET /api/doc/documents/[id]", async (_req: NextRequest, { params }: Params) => {
  const id = parseDocumentId((await params).id)
  if (id === null) return NextResponse.json({ error: "Document not found" }, { status: 404 })
  const userId = await getUserIdOrUnavailable()
  const { doc, forbidden } = await loadOwned(id, userId)

  if (!doc) return NextResponse.json({ error: "Document not found" }, { status: 404 })
  if (forbidden) return NextResponse.json({ error: "Unauthorized" }, { status: 403 })

  return NextResponse.json(doc)
})

export const PUT = withRouteErrors("PUT /api/doc/documents/[id]", async (req: NextRequest, { params }: Params) => {
  const id = parseDocumentId((await params).id)
  if (id === null) return NextResponse.json({ error: "Document not found" }, { status: 404 })
  const userId = await getUserIdOrUnavailable()
  const { db, doc, forbidden } = await loadOwned(id, userId)

  if (!doc) return NextResponse.json({ error: "Document not found" }, { status: 404 })
  if (forbidden) return NextResponse.json({ error: "Unauthorized" }, { status: 403 })

  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
  }
  const parsed = parseDocumentPatch(raw)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const body = parsed.patch

  // Only a real move is checked: re-sending the parent the row already has
  // (a queued patch merged with others) is always allowed.
  if (body.parentId !== undefined && body.parentId !== (doc.parentId ?? null)) {
    const check = await checkDocumentParent({ id, parentId: body.parentId, ownerId: doc.userId ?? null }, (rowId) =>
      loadDocumentTreeRow(db, rowId),
    )
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 })
  }

  const update: Partial<FileStats> & {
    title?: string
    content?: string
    parentId?: number | null
    previousSlug?: string | null
    updatedAt: Date
  } = {
    updatedAt: nextSaveStamp(doc.updatedAt),
  }
  if (body.title !== undefined) {
    const nextTitle = body.title.trim() || "Untitled"
    if (nextTitle !== doc.title) {
      const oldSlug = slugifySegment(doc.title)
      // Only worth remembering when the slug actually moved — a
      // capitalization/punctuation-only edit still resolves the old link as
      // the current one, and an old title with nothing sluggable in it
      // (`findItemByRef`'s row-id fallback) has no slug worth redirecting from.
      if (oldSlug && oldSlug !== slugifySegment(nextTitle)) update.previousSlug = oldSlug
    }
    update.title = nextTitle
  }
  if (body.content !== undefined) {
    update.content = body.content
    if (!doc.isFolder) Object.assign(update, await fileStatColumns(body.content, doc.format))
  }
  if (body.parentId !== undefined) update.parentId = body.parentId

  const baseVersions = readBaseVersions(raw)
  if (update.content !== undefined && baseVersions && doc.userId && !doc.isFolder) {
    const result = await writeDocumentContent(db, doc, { ...update, content: update.content }, baseVersions)
    if (result.status === "busy") return busyResponse()
    if (result.status === "removed") return NextResponse.json({ error: "Document not found" }, { status: 404 })
    const { updated, otherVersion } = result
    if (!otherVersion) return NextResponse.json(updated)
    return NextResponse.json({ ...updated, otherVersion }, { headers: { "x-other-version": String(otherVersion.id) } })
  }

  const [updated] = await db
    .update(documents)
    .set(update)
    .where(eq(documents.id, id))
    .returning()

  return NextResponse.json(updated)
})

export const DELETE = withRouteErrors("DELETE /api/doc/documents/[id]", async (_req: NextRequest, { params }: Params) => {
  const id = parseDocumentId((await params).id)
  if (id === null) return NextResponse.json({ error: "Document not found" }, { status: 404 })
  const userId = await getUserIdOrUnavailable()
  const { db, doc, forbidden } = await loadOwned(id, userId)

  if (!doc) return NextResponse.json({ error: "Document not found" }, { status: 404 })
  if (forbidden) return NextResponse.json({ error: "Unauthorized" }, { status: 403 })

  await db.delete(documents).where(eq(documents.id, id))

  return NextResponse.json({ success: true })
})
