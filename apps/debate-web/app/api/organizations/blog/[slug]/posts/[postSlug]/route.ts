import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { getUserId } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import {
  deleteOrganizationPost,
  getOrganizationPost,
  isPostSlugFree,
  mayModifyPost,
  resolveOrganizationAccess,
  updateOrganizationPost,
  writeWaitSeconds,
  type PostPatch,
} from "@/lib/organizations/blog-queries"
import { parseBody, parseSlug, parseStatus, parseTitle, parseWebUrl } from "@debate-ai/webview/lib/organizations/blog"

/**
 * One organization post.
 *
 * GET — the post with its Markdown body. A draft is shown only to the people
 *   who may modify it; to everyone else it is a 404, like a missing post.
 * PATCH { title?, body?, slug?, coverImage?, status? } — edit, publish
 *   (`status: "published"`) or unpublish (`"draft"`). Owners and admins may
 *   change any post; a member who may publish, only their own. An edit keeps
 *   the publish date; unpublishing clears it. Rate limited: 60 writes an hour.
 * DELETE — removes the post for good. Same permission as PATCH.
 */

type Context = { params: Promise<{ slug: string; postSlug: string }> }

export const GET = withRouteErrors("GET /api/organizations/blog/[slug]/posts/[postSlug]", async (_req: NextRequest, context: Context) => {
  const { slug, postSlug } = await context.params
  const db = await getDBFromContext()
  const userId = await getUserId().catch(() => null)
  const access = await resolveOrganizationAccess(db, slug, userId)
  if (!access) return NextResponse.json({ error: "No such organization." }, { status: 404 })
  const post = await getOrganizationPost(db, access.org.id, postSlug)
  const mayModify = !!post && !!userId && mayModifyPost(access, userId, post.author.id)
  if (!post || (post.status === "draft" && !mayModify)) {
    return NextResponse.json({ error: "No such post." }, { status: 404 })
  }
  return NextResponse.json({ post, canEdit: mayModify })
})

export const PATCH = withRouteErrors("PATCH /api/organizations/blog/[slug]/posts/[postSlug]", async (req: NextRequest, context: Context) => {
  const { slug, postSlug } = await context.params
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Sign in to edit posts." }, { status: 401 })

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
  const post = await getOrganizationPost(db, access.org.id, postSlug)
  if (!post) return NextResponse.json({ error: "No such post." }, { status: 404 })
  if (!mayModifyPost(access, userId, post.author.id)) {
    return NextResponse.json({ error: "You do not have permission to change this post." }, { status: 403 })
  }

  const patch: PostPatch = {}
  if (raw.title !== undefined) {
    const title = parseTitle(raw.title)
    if (!title.ok) return NextResponse.json({ error: title.error }, { status: 400 })
    patch.title = title.value
  }
  if (raw.body !== undefined) {
    const body = parseBody(raw.body)
    if (!body.ok) return NextResponse.json({ error: body.error }, { status: 400 })
    patch.body = body.value
  }
  if (raw.coverImage !== undefined) {
    const cover = parseWebUrl(raw.coverImage, "The cover image")
    if (!cover.ok) return NextResponse.json({ error: cover.error }, { status: 400 })
    patch.coverImage = cover.value
  }
  if (raw.status !== undefined) {
    const status = parseStatus(raw.status)
    if (!status.ok) return NextResponse.json({ error: status.error }, { status: 400 })
    patch.status = status.value
  }
  if (raw.slug !== undefined && raw.slug !== post.slug) {
    const parsed = parseSlug(raw.slug)
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
    if (!(await isPostSlugFree(db, access.org.id, parsed.value, post.id))) {
      return NextResponse.json({ error: "Another post already uses that slug." }, { status: 409 })
    }
    patch.slug = parsed.value
  }

  const wait = await writeWaitSeconds(db, userId, "edit")
  if (wait > 0) {
    return NextResponse.json(
      { error: `You are saving too fast. Try again in ${Math.ceil(wait / 60)} minute(s).` },
      { status: 429, headers: { "Retry-After": String(wait) } },
    )
  }

  await updateOrganizationPost(db, post, patch)
  const saved = await getOrganizationPost(db, access.org.id, patch.slug ?? post.slug)
  return NextResponse.json({ post: saved })
})

export const DELETE = withRouteErrors("DELETE /api/organizations/blog/[slug]/posts/[postSlug]", async (_req: NextRequest, context: Context) => {
  const { slug, postSlug } = await context.params
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Sign in to delete posts." }, { status: 401 })
  const db = await getDBFromContext()
  const access = await resolveOrganizationAccess(db, slug, userId)
  if (!access) return NextResponse.json({ error: "No such organization." }, { status: 404 })
  const post = await getOrganizationPost(db, access.org.id, postSlug)
  if (!post) return NextResponse.json({ error: "No such post." }, { status: 404 })
  if (!mayModifyPost(access, userId, post.author.id)) {
    return NextResponse.json({ error: "You do not have permission to delete this post." }, { status: 403 })
  }
  await deleteOrganizationPost(db, post.id)
  return NextResponse.json({ status: "deleted" })
})
