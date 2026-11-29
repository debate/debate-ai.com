import { NextRequest, NextResponse } from "next/server"
import { desc, eq } from "drizzle-orm"
import { getDBFromContext } from "@/lib/database/context"
import { savedRounds } from "@/lib/database/schema"
import { getUserId } from "@/lib/auth/session"
import { parseSavedRowData } from "@/lib/api/saved-rows"
import { readSavedRoundFlowIds } from "@debate-ai/round"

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
 *   isn't an integer.
 */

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
    const rows: { clientId: number; label: string; updatedAt: Date; data: string }[] = await db
      .select({
        clientId: savedRounds.clientId,
        label: savedRounds.label,
        updatedAt: savedRounds.updatedAt,
        data: savedRounds.data,
      })
      .from(savedRounds)
      .where(eq(savedRounds.userId, userId))
      .orderBy(desc(savedRounds.updatedAt))
    const using = rows
      .filter((row) => {
        const parsed = parseSavedRowData(row.data)
        return parsed.ok && readSavedRoundFlowIds(parsed.value).includes(usingFlow)
      })
      .map(({ clientId, label, updatedAt }) => ({ clientId, label, updatedAt }))
    return NextResponse.json(using)
  }

  const rows = await db
    .select({ clientId: savedRounds.clientId, label: savedRounds.label, updatedAt: savedRounds.updatedAt })
    .from(savedRounds)
    .where(eq(savedRounds.userId, userId))
    .orderBy(desc(savedRounds.updatedAt))

  return NextResponse.json(rows)
}
