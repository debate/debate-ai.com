import { NextResponse } from "next/server"
import { validateRecordingPrivacyPatch } from "@debate-ai/webview/lib/privacy/recording-release"
import { getDBFromContext } from "@/lib/database/context"
import { getRecordingPrivacy, saveRecordingPrivacy } from "@/lib/privacy/store"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"

/**
 * Settings → Privacy's recording release (`user_settings.recording_privacy`).
 *
 * GET — the signed-in user's `RecordingPrivacy` (defaults when unset).
 * PUT — a partial patch (`release`, `media`, `credit`, `realNameFormat`,
 *       `username`), validated by `validateRecordingPrivacyPatch`, which
 *       stamps the release version and time on agreement. Answers the
 *       stored value.
 *
 * Kept off the generic `/api/settings` PUT, like `/api/settings/welcome`:
 * publishers read this one value, and its agreement stamp is set here only.
 *
 * A failed session lookup answers `503 busy` (try again), not 401, and
 * writes nothing; only a real sign-out answers 401.
 */

export const GET = withRouteErrors("GET /api/settings/privacy", async () => {
  const userId = await getUserIdOrUnavailable()
  if (!userId) {
    return NextResponse.json({ error: "Sign in to load your privacy settings." }, { status: 401 })
  }
  const db = await getDBFromContext()
  return NextResponse.json({ privacy: await getRecordingPrivacy(db, userId) })
})

export const PUT = withRouteErrors("PUT /api/settings/privacy", async (request: Request) => {
  const userId = await getUserIdOrUnavailable()
  if (!userId) {
    return NextResponse.json({ error: "Sign in to save your privacy settings." }, { status: 401 })
  }
  const body = await request.json().catch(() => null)
  const db = await getDBFromContext()
  const previous = await getRecordingPrivacy(db, userId)
  const { value, errors } = validateRecordingPrivacyPatch(body, previous)
  if (errors.length > 0) {
    return NextResponse.json({ error: errors.join(" "), errors }, { status: 400 })
  }
  await saveRecordingPrivacy(db, userId, value)
  return NextResponse.json({ privacy: value })
})
