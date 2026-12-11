import { NextResponse } from "next/server"
import { asc, desc, eq } from "drizzle-orm"
import { getCorpusDBFromContext } from "@/lib/database/context"
import { topicStarterItems } from "@/lib/database/schema"
import { ensureTopicStarterColumns } from "@/lib/topic-starters/changes"
import { withRouteErrors } from "@/lib/api/route-errors"

/** Public catalogue for the Debate Editor Topic Starter sidebar.
 *
 * Metadata only — never the file body. Production rows store multi-megabyte
 * `.cmir` content inline; a previous `select()` of the first 100 published
 * files returned ~34 MB and OOMed the Worker (`exceededMemory` on
 * `d-ebate-app`). The tree paints from this lean list plus
 * `GET /api/topic-starters/file-index`; opening a file loads its body through
 * `GET /api/topic-starters/by-path` (or the extension's bulk cache from
 * `GET /api/topic-starters/all`).
 *
 * Folders sort *first*: the sidebar builds its tree from `parentId`, so a cap
 * that cut folders off (they used to sort last) left every file under them
 * pointing at a parent the client never received. Rows are marked
 * `indexOnly` so the client does not treat empty `content` as a loaded file.
 */
export const GET = withRouteErrors("GET /api/topic-starters", async () => {
  const db = await getCorpusDBFromContext()
  await ensureTopicStarterColumns(db)
  const rows = await db
    .select({
      id: topicStarterItems.id,
      title: topicStarterItems.title,
      format: topicStarterItems.format,
      parentId: topicStarterItems.parentId,
      isFolder: topicStarterItems.isFolder,
      tags: topicStarterItems.tags,
      published: topicStarterItems.published,
      year: topicStarterItems.year,
      topicCode: topicStarterItems.topicCode,
      updatedAt: topicStarterItems.updatedAt,
      author: topicStarterItems.author,
      quoteCount: topicStarterItems.quoteCount,
      blockCount: topicStarterItems.blockCount,
      pageCount: topicStarterItems.pageCount,
      charCount: topicStarterItems.charCount,
    })
    .from(topicStarterItems)
    .where(eq(topicStarterItems.published, true))
    .orderBy(desc(topicStarterItems.isFolder), asc(topicStarterItems.title))
    .limit(100)
  const items = rows.map((row: (typeof rows)[number]) => ({
    ...row,
    content: "",
    indexOnly: true as const,
  }))
  return NextResponse.json({ items, limit: 100 })
})
