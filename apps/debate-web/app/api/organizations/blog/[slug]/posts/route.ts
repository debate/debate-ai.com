import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { getUserId } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import {
  countPublishedPosts,
  insertOrganizationPost,
  isPostSlugFree,
  listOrganizationPosts,
  resolveOrganizationAccess,
  uniquePostSlug,
  writeWaitSeconds,
  getOrganizationPost,
} from "@/lib/organizations/blog-queries"
import { parseBody, parseSlug, parseStatus, parseTitle, parseWebUrl, slugify } from "@debate-ai/webview/lib/organizations/blog"

/**
 * An organization's blog.
 *
 * GET ?status=published|all&limit=&page= — published posts, newest first
 *   (summaries, no bodies). `status=all` also lists drafts and needs the right
 *   to publish; a member who may publish sees only their own drafts, an owner
 *   or admin sees every draft.
 * POST { title, body, slug?, coverImage?, status? } — owner/admin, or a member
 *   when the organization lets members publish. `slug` defaults to the title's
 *   (made unique with a numeric suffix); an explicit slug that is taken is a
 *   409. `status` is `draft` (default) or `published`. Rate limited: 10 new
 *   posts an hour and 30 a day per person, 429 with `Retry-After` beyond.
 */

type Context = { params: Promise<{ slug: string }> }

const PAGE_SIZE = 10
const MAX_PAGE_SIZE = 50

export const GET = withRouteErrors("GET /api/organizations/blog/[slug]/posts", async (req: NextRequest, context: Context) => {
  const { slug } = await context.params
  const params = req.nextUrl.searchParams
  const db = await getDBFromContext()
  const userId = await getUserId().catch(() => null)
  const access = await resolveOrganizationAccess(db, slug, userId)
  if (!access) return NextResponse.json({ error: "No such organization." }, { status: 404 })

  const wantsAll = params.get("status") === "all"
  if (wantsAll && !access.canPublish) {
    return NextResponse.json({ error: "Only people who can publish see drafts." }, { status: 403 })
  }
  const limitRaw = Number(params.get("limit"))
  const limit = Number.isInteger(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, MAX_PAGE_SIZE) : PAGE_SIZE
  const pageRaw = Number(params.get("page"))
  const page = Number.isInteger(pageRaw) && pageRaw > 1 ? pageRaw : 1

  const posts = await listOrganizationPosts(db, access.org.id, {
    status: wantsAll ? "all" : "published",
    authorId: wantsAll && !access.canManage ? (userId ?? undefined) : undefined,
    limit,
    offset: (page - 1) * limit,
  })
  const total = wantsAll ? undefined : await countPublishedPosts(db, access.org.id)
  return NextResponse.json({ posts, page, ...(total === undefined ? {} : { total }) })
})

export const POST = withRouteErrors("POST /api/organizations/blog/[slug]/posts", async (req: NextRequest, context: Context) => {
  const { slug } = await context.params
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Sign in to write a post." }, { status: 401 })

  let payload: unknown
  try {
    payload = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
  }
  const raw = (payload ?? {}) as Record<string, unknown>

  const db = await getDBFromContext()
  const access = await resolveOrganizationAccess(db, slug, userId)
  if (!access) return NextResponse.json({ error: "No such organization." }, { status: 404 })
  if (!access.canPublish) {
    return NextResponse.json({ error: "You do not have permission to publish for this organization." }, { status: 403 })
  }

  const title = parseTitle(raw.title)
  if (!title.ok) return NextResponse.json({ error: title.error }, { status: 400 })
  const body = parseBody(raw.body)
  if (!body.ok) return NextResponse.json({ error: body.error }, { status: 400 })
  const cover = parseWebUrl(raw.coverImage, "The cover image")
  if (!cover.ok) return NextResponse.json({ error: cover.error }, { status: 400 })
  const status = raw.status === undefined ? ({ ok: true, value: "draft" } as const) : parseStatus(raw.status)
  if (!status.ok) return NextResponse.json({ error: status.error }, { status: 400 })

  const wait = await writeWaitSeconds(db, userId, "create")
  if (wait > 0) {
    return NextResponse.json(
      { error: `You are posting too fast. Try again in ${Math.ceil(wait / 60)} minute(s).` },
      { status: 429, headers: { "Retry-After": String(wait) } },
    )
  }

  let postSlug: string
  if (raw.slug === undefined || raw.slug === null || raw.slug === "") {
    postSlug = await uniquePostSlug(db, access.org.id, slugify(title.value))
  } else {
    const parsed = parseSlug(raw.slug)
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
    if (!(await isPostSlugFree(db, access.org.id, parsed.value))) {
      return NextResponse.json({ error: "Another post already uses that slug." }, { status: 409 })
    }
    postSlug = parsed.value
  }

  await insertOrganizationPost(db, {
    organizationId: access.org.id,
    authorId: userId,
    slug: postSlug,
    title: title.value,
    body: body.value,
    coverImage: cover.value,
    status: status.value,
  })
  const post = await getOrganizationPost(db, access.org.id, postSlug)
  return NextResponse.json({ post }, { status: 201 })
})
