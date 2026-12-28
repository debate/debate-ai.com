import { NextRequest, NextResponse } from "next/server"
import { desc, eq } from "drizzle-orm"
import { getDBFromContext } from "@/lib/database/context"
import { savedFlows } from "@/lib/database/schema"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"

/**
 * Account-linked flow cloud save — TODO.md idea #17, follow-up (3), "flows"
 * half. One `saved_flows` row per (user, flow) pair, keyed by the local
 * `Flow.id` client-side. Unlike `app/api/doc/documents/route.ts`, there is
 * no anonymous/signed-out mode here — same as `/api/settings`, this is
 * account data, so the handler requires a session and returns 401 without
 * one; the client (`FlowHistoryDialog`'s cloud tab) falls back to a
 * "sign in to sync" message when signed out instead of calling this route.
 *
 * GET — list the current user's saved flows as summaries (`clientId`,
 *   `label`, `updatedAt`), newest first. Omits the full `data` blob so
 *   listing doesn't require parsing every row.
 *   The `X-Account-Id` header names the account the list belongs to, so the
 *   client keeps one account's removals from applying to another.
 */

async function handleGet(_req: NextRequest) {
  const userId = await getUserIdOrUnavailable()
  if (!userId) {
    return NextResponse.json({ error: "Sign in to view your saved flows." }, { status: 401 })
  }

  const db = await getDBFromContext()
  const rows = await db
    .select({ clientId: savedFlows.clientId, label: savedFlows.label, updatedAt: savedFlows.updatedAt })
    .from(savedFlows)
    .where(eq(savedFlows.userId, userId))
    .orderBy(desc(savedFlows.updatedAt))

  return NextResponse.json(rows, { headers: { "X-Account-Id": userId } })
}

// A failed session lookup (usually D1 overloaded) answers 503 busy with
// Retry-After (withRouteErrors) rather than the 401 `getUserId` gave it: the
// saved-flows / saved-rounds clients read 401 as "signed out", so a signed-in
// user was told to sign in and their save was reported as refused.
export const GET = withRouteErrors("GET /api/flows", handleGet)
