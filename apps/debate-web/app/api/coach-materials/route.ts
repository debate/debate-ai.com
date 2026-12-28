import { NextRequest, NextResponse } from "next/server"
import { asc, eq } from "drizzle-orm"
import { getDBFromContext } from "@/lib/database/context"
import { savedCoachMaterials } from "@/lib/database/schema"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import { parseSavedRows } from "@/lib/api/saved-rows"

/**
 * Account-linked coach-material sync — TODO.md idea #8
 * ("Video-Lecture-Training Coach AI"), "Account sync for coach materials
 * (and their version history)" follow-up. One `saved_coach_materials` row
 * per (user, material) pair, keyed by the caller-typed `CoachMaterial.id`.
 * Same account-only shape as `/api/round-pairings` — no anonymous/signed-out
 * mode, 401 without a session — since a synced material only exists once
 * explicitly saved.
 *
 * GET — every one of the current user's synced coach materials, in full
 *   (`CoachMaterial[]`, each with the row's own `updatedAt` mixed in — see
 *   below). A material's payload (a transcript or document's text) can be
 *   sizable, but still small enough that `useCoachMaterialsSync`'s merge and
 *   `CoachMaterialsPanel`'s library view can both use this one call directly
 *   without a per-material follow-up fetch.
 *
 *   `CoachMaterial` itself carries no `updatedAt`/`createdAt` of its own
 *   (`reviewedAt` only covers a review decision, not a save) — a genuine
 *   omission this discovered rather than a deliberate exclusion, since the
 *   PUT route below already tracks and returns this row's own `updatedAt` on
 *   every upsert. Mixing that same column into each listed row (as
 *   `SyncedCoachMaterial` in `coach-materials-client.ts`) is what lets Coach
 *   Materials join `debate-round`'s `cloudLibrary.ts` merge — see that
 *   module's own "joined next" history — without inventing a display
 *   timestamp `CoachMaterialsPanel` doesn't otherwise need.
 *
 *   The `X-Account-Id` header names the account the list belongs to, so the
 *   merge can keep its record of what the account held per account. It is left
 *   out when a stored row couldn't be read: the merge would take the missing
 *   material for one deleted on another device and drop its good local copy.
 */

export const GET = withRouteErrors(
  "GET /api/coach-materials",
  async (req: NextRequest) => {
    const userId = await getUserIdOrUnavailable()
    if (!userId) {
      return NextResponse.json({ error: "Sign in to view your synced coach materials." }, { status: 401 })
    }

    const db = await getDBFromContext()
    const rows = await db
      .select({ data: savedCoachMaterials.data, updatedAt: savedCoachMaterials.updatedAt })
      .from(savedCoachMaterials)
      .where(eq(savedCoachMaterials.userId, userId))
      .orderBy(asc(savedCoachMaterials.createdAt))

    const materials = parseSavedRows(rows, (value, row: { data: string; updatedAt: Date }) => ({
      ...(value as Record<string, unknown>),
      updatedAt: row.updatedAt.toISOString(),
    }))
    return NextResponse.json(materials, {
      headers: materials.length === rows.length ? { "X-Account-Id": userId } : undefined,
    })
  },
)
