import { NextRequest, NextResponse } from "next/server"
import { and, eq } from "drizzle-orm"
import { getDBFromContext } from "@/lib/database/context"
import { savedFlows } from "@/lib/database/schema"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import { nextSaveStamp } from "@/lib/api/save-stamp"
import { parseSavedRowData } from "@/lib/api/saved-rows"
import { deriveFlowLabel, hasFlowSaveConflict, isValidFlow, MAX_SAVED_FLOW_BYTES } from "@debate-ai/round"

/**
 * Account-linked flow cloud save — TODO.md idea #17, follow-up (3), "flows"
 * half. Single-saved-flow CRUD, keyed by `clientId` (the local `Flow.id`
 * assigned client-side by `useFlowStore`) within the current user's rows —
 * mirrors `/api/settings`'s account-only (401 without a session) mode
 * rather than `app/api/doc/documents/[id]/route.ts`'s anonymous-row
 * ownership model, since a saved flow only exists once synced to an
 * account.
 *
 * GET    — the full saved `Flow` for this `clientId`, or 404.
 * PUT    { flow: Flow, baseUpdatedAt?: string | null, force?: boolean } —
 *   validates (`isValidFlow`) and upserts, keyed by `(userId, clientId)`;
 *   the route's `clientId` must match `flow.id`. Rejects with 409 (see
 *   `hasFlowSaveConflict`) instead of overwriting when a row already exists
 *   and `baseUpdatedAt` doesn't match it, unless `force` is set.
 * DELETE — removes the saved flow for this `clientId`.
 */

function parseClientId(raw: string): number | null {
  const id = Number(raw)
  return Number.isInteger(id) ? id : null
}

async function handleGet(req: NextRequest, { params }: { params: Promise<{ clientId: string }> }) {
  const { clientId: rawClientId } = await params
  const clientId = parseClientId(rawClientId)
  if (clientId === null) return NextResponse.json({ error: "Invalid flow id." }, { status: 400 })

  const userId = await getUserIdOrUnavailable()
  if (!userId) {
    return NextResponse.json({ error: "Sign in to load your saved flows." }, { status: 401 })
  }

  const db = await getDBFromContext()
  const [row] = await db
    .select()
    .from(savedFlows)
    .where(and(eq(savedFlows.userId, userId), eq(savedFlows.clientId, clientId)))
    .limit(1)

  if (!row) return NextResponse.json({ error: "Saved flow not found." }, { status: 404 })

  // A row whose JSON can't be read answers a described 422 rather than an
  // unhandled throw (a bodiless 500), so the client can say what happened.
  const parsed = parseSavedRowData(row.data)
  if (!parsed.ok) {
    return NextResponse.json(
      { error: "This saved flow is damaged and can't be opened. You can remove it from your account." },
      { status: 422 },
    )
  }

  return NextResponse.json(parsed.value)
}

async function handlePut(req: NextRequest, { params }: { params: Promise<{ clientId: string }> }) {
  const { clientId: rawClientId } = await params
  const clientId = parseClientId(rawClientId)
  if (clientId === null) return NextResponse.json({ error: "Invalid flow id." }, { status: 400 })

  const userId = await getUserIdOrUnavailable()
  if (!userId) {
    return NextResponse.json({ error: "Sign in to save flows to your account." }, { status: 401 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
  }

  const flow = (body as { flow?: unknown } | null)?.flow
  if (!isValidFlow(flow)) {
    return NextResponse.json({ error: "Request body's \"flow\" is not a valid flow." }, { status: 400 })
  }
  if (flow.id !== clientId) {
    return NextResponse.json({ error: "The flow's id must match the URL's flow id." }, { status: 400 })
  }

  const data = JSON.stringify(flow)
  if (data.length > MAX_SAVED_FLOW_BYTES) {
    return NextResponse.json({ error: "This flow is too large to save to your account." }, { status: 413 })
  }

  const { baseUpdatedAt, force } = body as { baseUpdatedAt?: string | null; force?: boolean }

  const db = await getDBFromContext()
  const [existing] = await db
    .select({ label: savedFlows.label, updatedAt: savedFlows.updatedAt })
    .from(savedFlows)
    .where(and(eq(savedFlows.userId, userId), eq(savedFlows.clientId, clientId)))
    .limit(1)

  if (!force && hasFlowSaveConflict(existing ? existing.updatedAt.toISOString() : null, baseUpdatedAt)) {
    return NextResponse.json(
      {
        error: "This flow was saved from elsewhere since you last loaded it.",
        current: { clientId, label: existing!.label, updatedAt: existing!.updatedAt.toISOString() },
      },
      { status: 409 },
    )
  }

  const label = deriveFlowLabel(flow)
  const now = nextSaveStamp(existing?.updatedAt)

  await db
    .insert(savedFlows)
    .values({ userId, clientId, label, data, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: [savedFlows.userId, savedFlows.clientId],
      set: { label, data, updatedAt: now },
    })

  return NextResponse.json({ clientId, label, updatedAt: now.toISOString() })
}

async function handleDelete(req: NextRequest, { params }: { params: Promise<{ clientId: string }> }) {
  const { clientId: rawClientId } = await params
  const clientId = parseClientId(rawClientId)
  if (clientId === null) return NextResponse.json({ error: "Invalid flow id." }, { status: 400 })

  const userId = await getUserIdOrUnavailable()
  if (!userId) {
    return NextResponse.json({ error: "Sign in to manage your saved flows." }, { status: 401 })
  }

  const db = await getDBFromContext()
  await db.delete(savedFlows).where(and(eq(savedFlows.userId, userId), eq(savedFlows.clientId, clientId)))

  return NextResponse.json({ success: true })
}

// A failed session lookup (usually D1 overloaded) answers 503 busy with
// Retry-After (withRouteErrors) rather than the 401 `getUserId` gave it: the
// saved-flows / saved-rounds clients read 401 as "signed out", so a signed-in
// user was told to sign in and their save was reported as refused.
export const GET = withRouteErrors("GET /api/flows/[clientId]", handleGet)
export const PUT = withRouteErrors("PUT /api/flows/[clientId]", handlePut)
export const DELETE = withRouteErrors("DELETE /api/flows/[clientId]", handleDelete)
