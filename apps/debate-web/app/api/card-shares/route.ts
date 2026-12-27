import { NextRequest, NextResponse } from "next/server"
import { and, desc, eq, inArray, isNull } from "drizzle-orm"
import { Resend } from "resend"
import { renderEmail } from "@/lib/emails/render"
import { APP_EMAIL, APP_NAME } from "@debate-ai/webview/lib/config/site"
import { getDBFromContext } from "@/lib/database/context"
import { cardShares, user } from "@/lib/database/schema"
import { getSessionOrUnavailable } from "@/lib/auth/session"
import { isTransientRouteError, withRouteErrors } from "@/lib/api/route-errors"
import { getEnv } from "@/lib/env"
import {
  filterShareableContacts,
  isMissingTableError,
  notifyUser,
  toContactUser,
  userSummaryColumns,
} from "@/lib/contacts/server"
import { loadActiveOrganization } from "@/lib/organizations/server"
import {
  normalizeCardShareMessage,
  normalizeCardShareTitle,
  parseShareCode,
} from "@debate-ai/team-collaboration"

/**
 * Collab-card shares — a Debate Editor co-editing session's share code (and
 * relay guest pass) handed from one account to a contact, so the card shows
 * up as available on the recipient's account instead of only on the
 * clipboard the invite link was pasted into (`card_shares` in
 * `lib/database/schema.ts`; see packages/platform/debate-help-docs/content/docs/features/team-collaboration#contacts.mdx). Shares only
 * ever go to accepted contacts (or members of the active organization) with
 * no block in either direction —
 * `filterShareableContacts` — and blocking revokes them. Requires a session.
 *
 * GET   — `{ received, sent }`, live shares only (no `revokedAt`), newest
 *   first, each with the other party's user summary. While the session has an
 *   active organization, only shares with its members (lib/organizations).
 * POST  { shareCode, guestPass?, title?, message?, recipientIds: string[] }
 *   — validates the code's format (`parseShareCode`), upserts one row per
 *   shareable recipient (accepted contacts, plus the active organization's
 *   members) keyed on `(roomId, recipientId)` (re-sharing the
 *   same room refreshes the code/pass, clears any revoke, and re-notifies),
 *   and returns `{ shared, skipped }` ids. Each recipient also gets the
 *   `file-invite` email from @debate-ai/emails when a Resend key is set; a
 *   failed email never fails the share.
 * PATCH { id, action: "opened" } — recipient marks first open.
 * DELETE ?id= — owner revokes (row kept, `revokedAt` set, so a re-share
 *   upserts cleanly); recipient dismisses (row deleted).
 */

function unauthorized(message: string) {
  return NextResponse.json({ error: message }, { status: 401 })
}

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null)

export const GET = withRouteErrors("GET /api/card-shares", async () => {
  const session = await getSessionOrUnavailable()
  if (!session) return unauthorized("Sign in to see shared cards.")
  const me = session.user.id

  try {
    const db = await getDBFromContext()
    const base = {
      id: cardShares.id,
      roomId: cardShares.roomId,
      shareCode: cardShares.shareCode,
      guestPass: cardShares.guestPass,
      title: cardShares.title,
      message: cardShares.message,
      createdAt: cardShares.createdAt,
      updatedAt: cardShares.updatedAt,
      openedAt: cardShares.openedAt,
      other: userSummaryColumns,
    }
    const received = await db
      .select(base)
      .from(cardShares)
      .innerJoin(user, eq(user.id, cardShares.ownerId))
      .where(and(eq(cardShares.recipientId, me), isNull(cardShares.revokedAt)))
      .orderBy(desc(cardShares.updatedAt))
    const sent = await db
      .select(base)
      .from(cardShares)
      .innerJoin(user, eq(user.id, cardShares.recipientId))
      .where(and(eq(cardShares.ownerId, me), isNull(cardShares.revokedAt)))
      .orderBy(desc(cardShares.updatedAt))

    // An active organization narrows both lists to shares with its members.
    const org = await loadActiveOrganization(db, me, session.session.activeOrganizationId)
    const inScope = (r: (typeof received)[number]) => !org || org.memberIds.has(r.other.id)

    const shape = (r: (typeof received)[number]) => ({
      id: r.id,
      user: toContactUser(r.other),
      roomId: r.roomId,
      shareCode: r.shareCode,
      guestPass: r.guestPass ?? null,
      title: r.title,
      message: r.message ?? null,
      createdAt: iso(r.createdAt),
      updatedAt: iso(r.updatedAt),
      openedAt: iso(r.openedAt),
    })
    return NextResponse.json({ received: received.filter(inScope).map(shape), sent: sent.filter(inScope).map(shape) })
  } catch (error) {
    if (isMissingTableError(error)) {
      console.warn("card_shares table missing (migration pending)", error)
      return NextResponse.json({ received: [], sent: [] })
    }
    if (isTransientRouteError(error)) throw error
    console.error("Failed to load shared cards", error)
    return NextResponse.json({ error: "Failed to load shared cards." }, { status: 500 })
  }
})

export const POST = withRouteErrors("POST /api/card-shares", async (req: NextRequest) => {
  const session = await getSessionOrUnavailable()
  if (!session) return unauthorized("Sign in to share cards.")
  const me = session.user.id

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
  }
  const { shareCode, guestPass, title, message, recipientIds } = (body ?? {}) as {
    shareCode?: unknown
    guestPass?: unknown
    title?: unknown
    message?: unknown
    recipientIds?: unknown
  }

  const parsed = typeof shareCode === "string" ? parseShareCode(shareCode) : null
  if (!parsed) {
    return NextResponse.json({ error: "That does not look like a share code." }, { status: 400 })
  }
  if (!Array.isArray(recipientIds) || !recipientIds.every((id) => typeof id === "string")) {
    return NextResponse.json({ error: "Provide recipientIds as an array of user ids." }, { status: 400 })
  }
  const pass = typeof guestPass === "string" && guestPass.trim() ? guestPass.trim().slice(0, 512) : null
  const cardTitle = normalizeCardShareTitle(title)
  const note = normalizeCardShareMessage(message)

  try {
    const db = await getDBFromContext()
    const org = await loadActiveOrganization(db, me, session.session.activeOrganizationId)
    const shareable = await filterShareableContacts(db, me, recipientIds as string[], org?.memberIds)
    const shared: string[] = []
    const skipped: string[] = []
    const now = new Date()

    for (const recipientId of new Set(recipientIds as string[])) {
      if (!shareable.has(recipientId)) {
        skipped.push(recipientId)
        continue
      }
      await db
        .insert(cardShares)
        .values({
          ownerId: me,
          recipientId,
          roomId: parsed.roomId,
          shareCode: parsed.shareCode,
          guestPass: pass,
          title: cardTitle,
          message: note,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [cardShares.roomId, cardShares.recipientId],
          set: {
            ownerId: me,
            shareCode: parsed.shareCode,
            guestPass: pass,
            title: cardTitle,
            message: note,
            updatedAt: now,
            openedAt: null,
            revokedAt: null,
          },
        })
      await notifyUser(db, recipientId, {
        type: "card_shared",
        title: `${session.user.name} shared "${cardTitle}" with you`,
        body: note,
        link: "/contacts?tab=shared",
      })
      shared.push(recipientId)
    }

    await emailShareRecipients(db, shared, {
      inviterName: session.user.name,
      fileTitle: cardTitle,
      message: note,
      baseUrl: req.nextUrl.origin,
    })

    return NextResponse.json({ shared, skipped })
  } catch (error) {
    if (isTransientRouteError(error)) throw error
    console.error("Failed to share card", error)
    return NextResponse.json({ error: "Failed to share that card." }, { status: 500 })
  }
})

/** Sends the `file-invite` email to each new share's recipient. */
async function emailShareRecipients(
  db: Awaited<ReturnType<typeof getDBFromContext>>,
  recipientIds: string[],
  invite: { inviterName: string; fileTitle: string; message: string | null; baseUrl: string },
) {
  if (recipientIds.length === 0) return
  const resendKey = getEnv("RESEND_API_KEY") || getEnv("AUTH_RESEND_KEY")
  if (!resendKey) {
    console.log(`[dev] File invite email for ${recipientIds.length} recipient(s): ${invite.fileTitle}`)
    return
  }
  try {
    const recipients = await db
      .select({ email: user.email })
      .from(user)
      .where(inArray(user.id, recipientIds))
    const { applyUnsubscribeUrl, unsubscribeUrlFor } = await import("@/lib/emails/unsubscribe")
    const { canEmailKind } = await import("@/lib/emails/notification-settings")
    const email = await renderEmail("file-invite", invite)
    const resend = new Resend(resendKey)
    const results = await Promise.allSettled(
      recipients.map(async ({ email: to }: { email: string }) => {
        if (!(await canEmailKind(db, to, "file-invite"))) return { error: null }
        const unsub = unsubscribeUrlFor(to, invite.baseUrl)
        return resend.emails.send({
          from: `${APP_NAME} <${APP_EMAIL}>`,
          to,
          subject: email.subject,
          html: applyUnsubscribeUrl(email.html, unsub),
          text: applyUnsubscribeUrl(email.text, unsub),
          headers: { "List-Unsubscribe": `<${unsub}>` },
        })
      }),
    )
    for (const result of results) {
      const error = result.status === "rejected" ? result.reason : result.value.error
      if (error) console.error("Failed to email a card share", error)
    }
  } catch (error) {
    console.error("Failed to email card share recipients", error)
  }
}

export const PATCH = withRouteErrors("PATCH /api/card-shares", async (req: NextRequest) => {
  const session = await getSessionOrUnavailable()
  if (!session) return unauthorized("Sign in to open shared cards.")
  const me = session.user.id

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
  }
  const { id, action } = (body ?? {}) as { id?: unknown; action?: unknown }
  const rowId = Number(id)
  if (!Number.isInteger(rowId) || action !== "opened") {
    return NextResponse.json({ error: "Provide a share id and the action \"opened\"." }, { status: 400 })
  }

  try {
    const db = await getDBFromContext()
    await db
      .update(cardShares)
      .set({ openedAt: new Date() })
      .where(and(eq(cardShares.id, rowId), eq(cardShares.recipientId, me), isNull(cardShares.openedAt)))
    return NextResponse.json({ ok: true })
  } catch (error) {
    if (isTransientRouteError(error)) throw error
    console.error("Failed to mark share opened", error)
    return NextResponse.json({ error: "Failed to update that share." }, { status: 500 })
  }
})

export const DELETE = withRouteErrors("DELETE /api/card-shares", async (req: NextRequest) => {
  const session = await getSessionOrUnavailable()
  if (!session) return unauthorized("Sign in to manage shared cards.")
  const me = session.user.id

  const rowId = Number(req.nextUrl.searchParams.get("id"))
  if (!Number.isInteger(rowId)) {
    return NextResponse.json({ error: "Provide a share id." }, { status: 400 })
  }

  try {
    const db = await getDBFromContext()
    const rows = await db.select().from(cardShares).where(eq(cardShares.id, rowId)).limit(1)
    const row = rows[0]
    if (!row || (row.ownerId !== me && row.recipientId !== me)) {
      return NextResponse.json({ error: "No share with that id." }, { status: 404 })
    }
    if (row.ownerId === me) {
      const now = new Date()
      await db.update(cardShares).set({ revokedAt: now, updatedAt: now }).where(eq(cardShares.id, rowId))
    } else {
      await db.delete(cardShares).where(eq(cardShares.id, rowId))
    }
    return NextResponse.json({ ok: true })
  } catch (error) {
    if (isTransientRouteError(error)) throw error
    console.error("Failed to remove share", error)
    return NextResponse.json({ error: "Failed to remove that share." }, { status: 500 })
  }
})
