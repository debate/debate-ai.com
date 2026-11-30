import { NextRequest, NextResponse } from "next/server"
import { and, desc, eq, sql } from "drizzle-orm"
import { getDBFromContext } from "@/lib/database/context"
import { savedRounds } from "@/lib/database/schema"
import { getUserId } from "@/lib/auth/session"

/**
 * Account-linked round cloud save — TODO.md idea #17, follow-up (3)/(b),
 * "rounds" half. One `saved_rounds` row per (user, round) pair, keyed by the
 * local `Round.id` client-side. Same account-only shape as `/api/flows` —
 * no anonymous/signed-out mode, 401 without a session — since a saved round
 * only exists once explicitly synced to an account.
 *
 * GET — list the current user's saved rounds as summaries (`clientId`,
 *   `label`, `updatedAt`), newest first. Omits the full `data` blob so
 *   listing doesn't require parsing every row.
 * GET ?usingFlow=<flowId> — only the saved rounds whose `flowIds` include
 *   that flow (same summary shape), so removing a single saved flow can say
 *   which saved rounds would lose it. A round whose `data` can't be parsed
 *   is left out, since it can't be opened anyway. 400 when `usingFlow`
 *   isn't an integer. The match runs in SQL (`roundListsFlow`), so the
 *   route never loads or parses the rounds' `data` blobs.
 */

/**
 * True for a `saved_rounds` row whose `data.flowIds` lists `flowId` — the
 * SQL twin of `readSavedRoundFlowIds(JSON.parse(data)).includes(flowId)`.
 * Text that isn't valid JSON and a `flowIds` that isn't an array count as
 * listing no flows; only integer ids match (`"2"`, `2.5` and `true` don't).
 * The nested `CASE` keeps `json_type` / `json_each` off text that isn't
 * JSON, since both throw on it.
 */
function roundListsFlow(flowId: number) {
  return sql`exists (
    select 1 from json_each(
      case when json_valid(${savedRounds.data})
        then case when json_type(${savedRounds.data}, '$.flowIds') = 'array'
          then json_extract(${savedRounds.data}, '$.flowIds') else '[]' end
        else '[]' end
    ) as listed_flow
    where listed_flow.type = 'integer' and listed_flow.value = ${flowId}
  )`
}

export async function GET(req: NextRequest) {
  const rawUsingFlow = req.nextUrl.searchParams.get("usingFlow")
  const usingFlow = rawUsingFlow === null ? null : Number(rawUsingFlow)
  if (rawUsingFlow !== null && (rawUsingFlow.trim() === "" || !Number.isInteger(usingFlow))) {
    return NextResponse.json({ error: "Invalid flow id." }, { status: 400 })
  }

  const userId = await getUserId()
  if (!userId) {
    return NextResponse.json({ error: "Sign in to view your saved rounds." }, { status: 401 })
  }

  const db = await getDBFromContext()

  if (usingFlow !== null) {
    const using = await db
      .select({ clientId: savedRounds.clientId, label: savedRounds.label, updatedAt: savedRounds.updatedAt })
      .from(savedRounds)
      .where(and(eq(savedRounds.userId, userId), roundListsFlow(usingFlow)))
      .orderBy(desc(savedRounds.updatedAt))
    return NextResponse.json(using)
  }

  const rows = await db
    .select({ clientId: savedRounds.clientId, label: savedRounds.label, updatedAt: savedRounds.updatedAt })
    .from(savedRounds)
    .where(eq(savedRounds.userId, userId))
    .orderBy(desc(savedRounds.updatedAt))

  return NextResponse.json(rows)
}
