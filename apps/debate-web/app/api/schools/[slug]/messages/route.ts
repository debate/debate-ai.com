import { NextRequest, NextResponse } from "next/server"
import { isProfileSlug } from "@debate-ai/rankings/src/leaderboard/follows/profile-follows"
import { withRouteErrors } from "@/lib/api/route-errors"
import { getSessionOrUnavailable } from "@/lib/auth/session"
import { getDBFromContext } from "@/lib/database/context"
import { schoolManager } from "@/lib/school-claims/access"
import { storedSchoolSlug } from "@/lib/school-claims/queries"
import {
  insertSchoolMessage,
  listSchoolMessages,
  markSchoolMessagesRead,
  normalizeSchoolMessageBody,
} from "@/lib/school-claims/messages"

/**
 * Messages left on a school page for its coaches / owners.
 *
 * GET — owners (and staff) list newest-first messages; marks them read when
 *   `?markRead=1` is set.
 * POST `{ body }` — any signed-in user leaves a message for the school.
 *
 * A failed session lookup answers `503 busy`, so a coach is not told they may
 * not read their own inbox.
 */

type Context = { params: Promise<{ slug: string }> }

export const GET = withRouteErrors("GET /api/schools/[slug]/messages", async (req: NextRequest, { params }: Context) => {
  const { slug: requested } = await params
  if (!isProfileSlug(requested)) return NextResponse.json({ error: "Not a school URL segment." }, { status: 400 })
  const db = await getDBFromContext()
  const slug = await storedSchoolSlug(db, requested)
  const viewer = await schoolManager(slug)
  if (!viewer.canManage) {
    return NextResponse.json({ error: "Only the school's coaches can read its messages." }, { status: 403 })
  }
  const messages = await listSchoolMessages(db, slug)
  if (req.nextUrl.searchParams.get("markRead") === "1") {
    await markSchoolMessagesRead(db, slug)
    for (const message of messages) {
      if (message.readAt == null) message.readAt = Date.now()
    }
  }
  return NextResponse.json({ messages })
})

export const POST = withRouteErrors("POST /api/schools/[slug]/messages", async (req: NextRequest, { params }: Context) => {
  const session = await getSessionOrUnavailable()
  if (!session?.user?.id) return NextResponse.json({ error: "Sign in to leave a message." }, { status: 401 })
  const { slug: requested } = await params
  if (!isProfileSlug(requested)) return NextResponse.json({ error: "Not a school URL segment." }, { status: 400 })
  const parsed = normalizeSchoolMessageBody((await req.json().catch(() => null) as { body?: unknown } | null)?.body)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const db = await getDBFromContext()
  const slug = await storedSchoolSlug(db, requested)
  const message = await insertSchoolMessage(db, {
    schoolSlug: slug,
    senderId: session.user.id,
    body: parsed.body,
  })
  return NextResponse.json({ message }, { status: 201 })
})
