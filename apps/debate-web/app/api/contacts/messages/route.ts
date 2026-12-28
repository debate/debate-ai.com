import { NextRequest, NextResponse } from "next/server"
import { and, asc, desc, eq, gt, isNull, lt, or } from "drizzle-orm"
import { getDBFromContext } from "@/lib/database/context"
import { directMessages, userPresence } from "@/lib/database/schema"
import { getSessionOrUnavailable } from "@/lib/auth/session"
import { busyResponse, isTransientRouteError, withRouteErrors } from "@/lib/api/route-errors"
import {
  filterShareableContacts,
  findUserById,
  isMissingTableError,
  notifyUser,
  toContactUser,
} from "@/lib/contacts/server"
import { ensureDirectMessageTables } from "@/lib/contacts/ensure-message-tables"
import { loadActiveOrganization } from "@/lib/organizations/server"
import {
  DIRECT_MESSAGE_PAGE_SIZE,
  MAX_DIRECT_MESSAGE_LENGTH,
  normalizeDirectMessageBody,
  isPresenceOnline,
} from "@debate-ai/team-collaboration"

/**
 * 1:1 direct messages between accepted contacts (or active-org teammates).
 *
 * GET   ?with=<userId>[&after=<id> | &before=<id>] — the thread with that
 *   peer, oldest→newest. Without either it is the newest page (the last
 *   `DIRECT_MESSAGE_PAGE_SIZE` messages), so a long thread opens on its latest
 *   messages; with `before` it is the newest page of messages older than that
 *   id ("Load older messages"); with `after` it is the oldest page of messages
 *   after that id, which a poll catches up on. The newest and `before` pages
 *   also answer `hasOlder` (one extra row is read to know). Passing both is a
 *   400. Marks nothing as read.
 * POST  { peerId, body } — send a message; notifies the peer.
 * PATCH { peerId, action: "read" } — mark every unread message from that peer
 *   as read for the caller.
 */

function unauthorized(message: string) {
  return NextResponse.json({ error: message }, { status: 401 })
}

/** `null` when absent, `NaN` when malformed, else a non-negative integer id. */
function parseMessageId(raw: string | null): number | null {
  if (raw == null || raw === "") return null
  const id = Number(raw)
  return Number.isInteger(id) && id >= 0 ? id : Number.NaN
}

function iso(d: Date | null | undefined): string | null {
  return d ? new Date(d).toISOString() : null
}

async function assertCanMessage(me: string, peerId: string, organizationId: string | null | undefined) {
  const db = await getDBFromContext()
  await ensureDirectMessageTables(db)
  const peer = await findUserById(db, peerId)
  if (!peer) return { error: NextResponse.json({ error: "That account was not found." }, { status: 404 }) as NextResponse }
  const org = await loadActiveOrganization(db, me, organizationId)
  const shareable = await filterShareableContacts(db, me, [peerId], org?.memberIds ?? new Set())
  if (!shareable.has(peerId)) {
    return {
      error: NextResponse.json(
        { error: "You can only message contacts (or teammates in your active organization)." },
        { status: 403 },
      ) as NextResponse,
    }
  }
  return { db, peer }
}

export const GET = withRouteErrors("GET /api/contacts/messages", async (req: NextRequest) => {
  const session = await getSessionOrUnavailable()
  if (!session) return unauthorized("Sign in to read messages.")
  const me = session.user.id
  const peerId = req.nextUrl.searchParams.get("with")?.trim() ?? ""
  if (!peerId) return NextResponse.json({ error: "Pass ?with=<userId>." }, { status: 400 })
  const afterId = parseMessageId(req.nextUrl.searchParams.get("after"))
  if (Number.isNaN(afterId)) return NextResponse.json({ error: "Invalid after id." }, { status: 400 })
  const beforeId = parseMessageId(req.nextUrl.searchParams.get("before"))
  if (Number.isNaN(beforeId)) return NextResponse.json({ error: "Invalid before id." }, { status: 400 })
  if (afterId != null && beforeId != null) {
    return NextResponse.json({ error: "Pass after or before, not both." }, { status: 400 })
  }

  try {
    const gate = await assertCanMessage(me, peerId, session.session.activeOrganizationId)
    if ("error" in gate && gate.error) return gate.error
    const { db, peer } = gate

    const pair = or(
      and(eq(directMessages.senderId, me), eq(directMessages.recipientId, peerId)),
      and(eq(directMessages.senderId, peerId), eq(directMessages.recipientId, me)),
    )
    const where =
      afterId != null
        ? and(pair, gt(directMessages.id, afterId))
        : beforeId != null
          ? and(pair, lt(directMessages.id, beforeId))
          : pair
    // A newest-first page (no `after`) reads one extra row to know if older ones exist.
    const catchUp = afterId != null

    const page = await db
      .select({
        id: directMessages.id,
        senderId: directMessages.senderId,
        recipientId: directMessages.recipientId,
        body: directMessages.body,
        createdAt: directMessages.createdAt,
        readAt: directMessages.readAt,
      })
      .from(directMessages)
      .where(where!)
      .orderBy(catchUp ? asc(directMessages.id) : desc(directMessages.id))
      .limit(catchUp ? DIRECT_MESSAGE_PAGE_SIZE : DIRECT_MESSAGE_PAGE_SIZE + 1)
    const hasOlder = !catchUp && page.length > DIRECT_MESSAGE_PAGE_SIZE
    // A newest-first page is reversed; the response is always oldest-first.
    const rows = catchUp ? page : page.slice(0, DIRECT_MESSAGE_PAGE_SIZE).reverse()

    const [presence] = await db
      .select({ lastSeenAt: userPresence.lastSeenAt })
      .from(userPresence)
      .where(eq(userPresence.userId, peerId))
      .limit(1)

    return NextResponse.json({
      peer: toContactUser(peer),
      online: isPresenceOnline(presence?.lastSeenAt),
      ...(catchUp ? {} : { hasOlder }),
      messages: rows.map((row: (typeof rows)[number]) => ({
        id: row.id,
        senderId: row.senderId,
        recipientId: row.recipientId,
        body: row.body,
        createdAt: iso(row.createdAt)!,
        readAt: iso(row.readAt),
      })),
    })
  } catch (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json({ peer: null, online: false, messages: [] })
    }
    if (isTransientRouteError(error)) return busyResponse()
    console.error("Failed to load direct messages", error)
    return NextResponse.json({ error: "Failed to load messages." }, { status: 500 })
  }
})

export const POST = withRouteErrors("POST /api/contacts/messages", async (req: NextRequest) => {
  const session = await getSessionOrUnavailable()
  if (!session) return unauthorized("Sign in to send messages.")
  const me = session.user.id

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
  }
  const { peerId: peerRaw, body: rawBody } = (body ?? {}) as { peerId?: unknown; body?: unknown }
  const peerId = typeof peerRaw === "string" ? peerRaw.trim() : ""
  if (!peerId) return NextResponse.json({ error: "peerId is required." }, { status: 400 })
  const text = normalizeDirectMessageBody(rawBody)
  if (!text) {
    return NextResponse.json(
      { error: `Message must be 1–${MAX_DIRECT_MESSAGE_LENGTH} characters.` },
      { status: 400 },
    )
  }

  try {
    const gate = await assertCanMessage(me, peerId, session.session.activeOrganizationId)
    if ("error" in gate && gate.error) return gate.error
    const { db, peer } = gate

    const inserted = await db
      .insert(directMessages)
      .values({
        senderId: me,
        recipientId: peerId,
        body: text,
        createdAt: new Date(),
      })
      .returning({
        id: directMessages.id,
        senderId: directMessages.senderId,
        recipientId: directMessages.recipientId,
        body: directMessages.body,
        createdAt: directMessages.createdAt,
        readAt: directMessages.readAt,
      })
    const row = inserted[0]
    if (!row) return NextResponse.json({ error: "Failed to send message." }, { status: 500 })

    const preview = text.length > 120 ? `${text.slice(0, 117)}…` : text
    await notifyUser(db, peerId, {
      type: "direct_message",
      title: `${session.user.name || "Someone"} sent you a message`,
      body: preview,
      link: `/contacts?message=${encodeURIComponent(me)}`,
    })

    return NextResponse.json({
      message: {
        id: row.id,
        senderId: row.senderId,
        recipientId: row.recipientId,
        body: row.body,
        createdAt: iso(row.createdAt)!,
        readAt: iso(row.readAt),
      },
      peer,
    })
  } catch (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json({ error: "Messaging is not available yet." }, { status: 503 })
    }
    if (isTransientRouteError(error)) return busyResponse()
    console.error("Failed to send direct message", error)
    return NextResponse.json({ error: "Failed to send message." }, { status: 500 })
  }
})

export const PATCH = withRouteErrors("PATCH /api/contacts/messages", async (req: NextRequest) => {
  const session = await getSessionOrUnavailable()
  if (!session) return unauthorized("Sign in to update messages.")
  const me = session.user.id

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
  }
  const { peerId: peerRaw, action } = (body ?? {}) as { peerId?: unknown; action?: unknown }
  const peerId = typeof peerRaw === "string" ? peerRaw.trim() : ""
  if (!peerId) return NextResponse.json({ error: "peerId is required." }, { status: 400 })
  if (action !== "read") return NextResponse.json({ error: 'action must be "read".' }, { status: 400 })

  try {
    const gate = await assertCanMessage(me, peerId, session.session.activeOrganizationId)
    if ("error" in gate && gate.error) return gate.error
    const { db } = gate
    const now = new Date()
    await db
      .update(directMessages)
      .set({ readAt: now })
      .where(
        and(
          eq(directMessages.senderId, peerId),
          eq(directMessages.recipientId, me),
          isNull(directMessages.readAt),
        ),
      )
    return NextResponse.json({ ok: true })
  } catch (error) {
    if (isMissingTableError(error)) return NextResponse.json({ ok: true })
    if (isTransientRouteError(error)) return busyResponse()
    console.error("Failed to mark messages read", error)
    return NextResponse.json({ error: "Failed to mark messages read." }, { status: 500 })
  }
})
