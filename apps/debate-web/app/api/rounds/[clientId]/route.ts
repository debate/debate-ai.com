import { NextRequest, NextResponse } from "next/server"
import { and, eq, inArray, sql } from "drizzle-orm"
import { getDBFromContext } from "@/lib/database/context"
import { savedFlows, savedRounds } from "@/lib/database/schema"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import { nextSaveStamp } from "@/lib/api/save-stamp"
import { parseSavedRowData } from "@/lib/api/saved-rows"
import {
  deriveRoundLabel,
  hasRoundSaveConflict,
  isValidRound,
  MAX_SAVED_ROUND_BYTES,
  planSavedRoundFlowRemoval,
  readSavedRoundFlowIds,
  type DeleteSavedRoundResult,
} from "@debate-ai/round"

/**
 * Account-linked round cloud save — TODO.md idea #17, follow-up (3)/(b),
 * "rounds" half. Single-saved-round CRUD, keyed by `clientId` (the local
 * `Round.id` assigned client-side by `useFlowStore`) within the current
 * user's rows — mirrors `/api/flows/[clientId]`'s account-only (401
 * without a session) mode.
 *
 * GET    — the full saved `Round` for this `clientId`, or 404.
 * PUT    { round: Round, baseUpdatedAt?: string | null, force?: boolean,
 *   requireExisting?: boolean } —
 *   validates (`isValidRound`) and upserts, keyed by `(userId, clientId)`;
 *   the route's `clientId` must match `round.id`. Rejects with 409 (see
 *   `hasRoundSaveConflict`) instead of overwriting when a row already
 *   exists and `baseUpdatedAt` doesn't match it, unless `force` is set.
 *   With `requireExisting` (auto-save) it only updates: when the round is no
 *   longer in the account it answers 410 instead of putting it back.
 * DELETE — removes the saved round for this `clientId`. With
 *   `?withFlows=1` it also removes the round's saved flows (`flowIds`),
 *   except those another of the user's saved rounds points at
 *   (`planSavedRoundFlowRemoval`), and answers a `DeleteSavedRoundResult`.
 *   A round whose own `data` can't be read is removed with none of its
 *   flows (`flowsUnreadable: true`); another round that can't be read is
 *   treated as using no flows, since it can't be opened anyway. The flow
 *   deletes and the round delete run as one `db.batch` (a transaction on
 *   D1), so a failure leaves every row in place, and each flow delete
 *   re-checks in SQL that no other saved round of the user points at the
 *   flow (`notUsedByAnotherRound`), so a round saved from another tab
 *   between the read and the delete keeps its flows. The same batch reads
 *   back which of the round's saved flows are left, so `removedFlowIds` /
 *   `keptFlowIds` describe the account after the delete — a flow another
 *   tab removed in between is reported as removed, not kept.
 */

/** Flow ids per `IN (…)` query, well under D1's bound-parameter limit. */
const FLOW_ID_CHUNK = 50

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/**
 * True for a `saved_flows` row that none of the user's other saved rounds
 * lists in its `flowIds` — the SQL twin of `planSavedRoundFlowRemoval`, run
 * inside the delete itself. A round whose `data` isn't valid JSON, or whose
 * `flowIds` isn't an array, counts as using no flows (as in the plan);
 * only integer ids match (as `readSavedRoundFlowIds` reads them). The
 * nested `CASE` keeps `json_type` / `json_each` off text that isn't JSON.
 */
function notUsedByAnotherRound(userId: string, clientId: number) {
  return sql`not exists (
    select 1 from saved_rounds as other_round, json_each(
      case when json_valid(other_round.data)
        then case when json_type(other_round.data, '$.flowIds') = 'array'
          then json_extract(other_round.data, '$.flowIds') else '[]' end
        else '[]' end
    ) as used_flow
    where other_round.user_id = ${userId}
      and other_round.client_id <> ${clientId}
      and used_flow.type = 'integer'
      and used_flow.value = ${savedFlows.clientId}
  )`
}

function parseClientId(raw: string): number | null {
  const id = Number(raw)
  return Number.isInteger(id) ? id : null
}

async function handleGet(req: NextRequest, { params }: { params: Promise<{ clientId: string }> }) {
  const { clientId: rawClientId } = await params
  const clientId = parseClientId(rawClientId)
  if (clientId === null) return NextResponse.json({ error: "Invalid round id." }, { status: 400 })

  const userId = await getUserIdOrUnavailable()
  if (!userId) {
    return NextResponse.json({ error: "Sign in to load your saved rounds." }, { status: 401 })
  }

  const db = await getDBFromContext()
  const [row] = await db
    .select()
    .from(savedRounds)
    .where(and(eq(savedRounds.userId, userId), eq(savedRounds.clientId, clientId)))
    .limit(1)

  if (!row) return NextResponse.json({ error: "Saved round not found." }, { status: 404 })

  // A row whose JSON can't be read answers a described 422 rather than an
  // unhandled throw (a bodiless 500), so the client can say what happened.
  const parsed = parseSavedRowData(row.data)
  if (!parsed.ok) {
    return NextResponse.json(
      { error: "This saved round is damaged and can't be opened. You can remove it from your account." },
      { status: 422 },
    )
  }

  return NextResponse.json(parsed.value)
}

async function handlePut(req: NextRequest, { params }: { params: Promise<{ clientId: string }> }) {
  const { clientId: rawClientId } = await params
  const clientId = parseClientId(rawClientId)
  if (clientId === null) return NextResponse.json({ error: "Invalid round id." }, { status: 400 })

  const userId = await getUserIdOrUnavailable()
  if (!userId) {
    return NextResponse.json({ error: "Sign in to save rounds to your account." }, { status: 401 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
  }

  const round = (body as { round?: unknown } | null)?.round
  if (!isValidRound(round)) {
    return NextResponse.json({ error: "Request body's \"round\" is not a valid round." }, { status: 400 })
  }
  if (round.id !== clientId) {
    return NextResponse.json({ error: "The round's id must match the URL's round id." }, { status: 400 })
  }

  const data = JSON.stringify(round)
  if (data.length > MAX_SAVED_ROUND_BYTES) {
    return NextResponse.json({ error: "This round is too large to save to your account." }, { status: 413 })
  }

  const { baseUpdatedAt, force, requireExisting } = body as {
    baseUpdatedAt?: string | null
    force?: boolean
    requireExisting?: boolean
  }

  const db = await getDBFromContext()
  const [existing] = await db
    .select({ label: savedRounds.label, updatedAt: savedRounds.updatedAt })
    .from(savedRounds)
    .where(and(eq(savedRounds.userId, userId), eq(savedRounds.clientId, clientId)))
    .limit(1)

  if (!force && hasRoundSaveConflict(existing ? existing.updatedAt.toISOString() : null, baseUpdatedAt)) {
    return NextResponse.json(
      {
        error: "This round was saved from elsewhere since you last loaded it.",
        current: { clientId, label: existing!.label, updatedAt: existing!.updatedAt.toISOString() },
      },
      { status: 409 },
    )
  }

  const label = deriveRoundLabel(round)
  const now = nextSaveStamp(existing?.updatedAt)

  if (requireExisting === true) {
    // An update, not an upsert, so a delete that lands after the read above
    // isn't undone either.
    const updated = await db
      .update(savedRounds)
      .set({ label, data, updatedAt: now })
      .where(and(eq(savedRounds.userId, userId), eq(savedRounds.clientId, clientId)))
      .returning({ clientId: savedRounds.clientId })
    if (updated.length === 0) {
      return NextResponse.json({ error: "This round was removed from your account." }, { status: 410 })
    }
    return NextResponse.json({ clientId, label, updatedAt: now.toISOString() })
  }

  await db
    .insert(savedRounds)
    .values({ userId, clientId, label, data, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: [savedRounds.userId, savedRounds.clientId],
      set: { label, data, updatedAt: now },
    })

  return NextResponse.json({ clientId, label, updatedAt: now.toISOString() })
}

async function handleDelete(req: NextRequest, { params }: { params: Promise<{ clientId: string }> }) {
  const { clientId: rawClientId } = await params
  const clientId = parseClientId(rawClientId)
  if (clientId === null) return NextResponse.json({ error: "Invalid round id." }, { status: 400 })

  const userId = await getUserIdOrUnavailable()
  if (!userId) {
    return NextResponse.json({ error: "Sign in to manage your saved rounds." }, { status: 401 })
  }

  const db = await getDBFromContext()
  const ownRound = and(eq(savedRounds.userId, userId), eq(savedRounds.clientId, clientId))

  if (req.nextUrl.searchParams.get("withFlows") !== "1") {
    await db.delete(savedRounds).where(ownRound)
    return NextResponse.json({ success: true })
  }

  const rounds: { clientId: number; data: string }[] = await db
    .select({ clientId: savedRounds.clientId, data: savedRounds.data })
    .from(savedRounds)
    .where(eq(savedRounds.userId, userId))
  const target = rounds.find((row) => row.clientId === clientId)
  const parsedTarget = target ? parseSavedRowData(target.data) : null
  const flowsUnreadable = parsedTarget !== null && !parsedTarget.ok
  const roundFlowIds = parsedTarget?.ok ? readSavedRoundFlowIds(parsedTarget.value) : []

  const otherRoundsFlowIds = rounds
    .filter((row) => row.clientId !== clientId)
    .map((row) => {
      const parsed = parseSavedRowData(row.data)
      return parsed.ok ? readSavedRoundFlowIds(parsed.value) : []
    })
  const plan = planSavedRoundFlowRemoval(roundFlowIds, otherRoundsFlowIds)

  // Only report flows that are actually in the account.
  const saved = new Set<number>()
  for (const ids of chunk([...plan.remove, ...plan.kept], FLOW_ID_CHUNK)) {
    const rows: { clientId: number }[] = await db
      .select({ clientId: savedFlows.clientId })
      .from(savedFlows)
      .where(and(eq(savedFlows.userId, userId), inArray(savedFlows.clientId, ids)))
    for (const row of rows) saved.add(row.clientId)
  }
  const plannedRemovals = plan.remove.filter((id) => saved.has(id))

  // One batch (a transaction on D1): the flows and the round go together or
  // not at all. Each flow delete re-checks that no other saved round uses
  // the flow. The batch ends by reading which of the round's saved flows
  // are still in the account, so a flow another tab removed between the
  // read and the batch reads as gone rather than kept.
  const flowDeletes = chunk(plannedRemovals, FLOW_ID_CHUNK).map((ids) =>
    db
      .delete(savedFlows)
      .where(
        and(
          eq(savedFlows.userId, userId),
          inArray(savedFlows.clientId, ids),
          notUsedByAnotherRound(userId, clientId),
        ),
      ),
  )
  const remainingReads = chunk([...saved], FLOW_ID_CHUNK).map((ids) =>
    db
      .select({ clientId: savedFlows.clientId })
      .from(savedFlows)
      .where(and(eq(savedFlows.userId, userId), inArray(savedFlows.clientId, ids))),
  )
  let remaining: Set<number>
  try {
    const results = (await db.batch([
      db.delete(savedRounds).where(ownRound),
      ...flowDeletes,
      ...remainingReads,
    ])) as unknown[]
    remaining = new Set(
      (results.slice(1 + flowDeletes.length) as { clientId: number }[][]).flat().map((row) => row.clientId),
    )
  } catch {
    return NextResponse.json(
      { error: "Couldn't remove this saved round. Nothing was removed. Try again." },
      { status: 500 },
    )
  }

  // Report by what is left in the account: a flow is removed when it is gone
  // (this delete took it, or another tab did first) and kept when it stays
  // (another round used it already, or one saved since the read uses it).
  const roundOrder = [...plan.remove, ...plan.kept].filter((id) => saved.has(id))
  const removedFlowIds = roundOrder.filter((id) => !remaining.has(id))
  const keptFlowIds = roundOrder.filter((id) => remaining.has(id))

  const result: DeleteSavedRoundResult = { removedFlowIds, keptFlowIds, flowsUnreadable }
  return NextResponse.json({ success: true, ...result })
}

// A failed session lookup (usually D1 overloaded) answers 503 busy with
// Retry-After (withRouteErrors) rather than the 401 `getUserId` gave it: the
// saved-flows / saved-rounds clients read 401 as "signed out", so a signed-in
// user was told to sign in and their save was reported as refused.
export const GET = withRouteErrors("GET /api/rounds/[clientId]", handleGet)
export const PUT = withRouteErrors("PUT /api/rounds/[clientId]", handlePut)
export const DELETE = withRouteErrors("DELETE /api/rounds/[clientId]", handleDelete)
