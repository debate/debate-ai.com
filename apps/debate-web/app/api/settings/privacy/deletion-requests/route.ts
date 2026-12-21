import { NextResponse } from "next/server"
import { validateDeletionRequest } from "@debate-ai/webview/lib/privacy/recording-release"
import { getAdminEmails } from "@/lib/auth/admin"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import { getDBFromContext } from "@/lib/database/context"
import {
  createDeletionRequest,
  listDeletionRequests,
  notifyAdminsOfDeletionRequest,
} from "@/lib/privacy/store"

/**
 * Settings → Privacy's "request deletion" form.
 *
 * GET  — the signed-in user's own requests and their status.
 * POST — `{ scope: "all" | "part", categories?, details? }`; files a request
 *        and pings the admins. Nothing is deleted automatically: an admin
 *        works the request.
 *
 * A failed session lookup answers `503 busy` (try again), not 401, and
 * writes nothing; only a real sign-out answers 401.
 */

export const GET = withRouteErrors("GET /api/settings/privacy/deletion-requests", async () => {
  const userId = await getUserIdOrUnavailable()
  if (!userId) {
    return NextResponse.json({ error: "Sign in to see your deletion requests." }, { status: 401 })
  }
  const db = await getDBFromContext()
  return NextResponse.json({ requests: await listDeletionRequests(db, userId) })
})

export const POST = withRouteErrors("POST /api/settings/privacy/deletion-requests", async (request: Request) => {
  const userId = await getUserIdOrUnavailable()
  if (!userId) {
    return NextResponse.json({ error: "Sign in to request a deletion." }, { status: 401 })
  }
  const { value, errors } = validateDeletionRequest(await request.json().catch(() => null))
  if (!value) {
    return NextResponse.json({ error: errors.join(" "), errors }, { status: 400 })
  }
  const db = await getDBFromContext()
  const created = await createDeletionRequest(db, userId, value)
  await notifyAdminsOfDeletionRequest(db, getAdminEmails(), created)
  return NextResponse.json({ request: created }, { status: 201 })
})
