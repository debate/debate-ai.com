import { NextResponse } from "next/server"
import { withRouteErrors } from "@/lib/api/route-errors"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { getRoundRecordingsBucket, isOwnRoundFileKey } from "@/lib/round-recordings/storage"

/**
 * GET ?key=round-recordings/<userId>/<roundId>/<file> — streams one of the
 * signed-in user's own round files back. The bucket is private; this is the
 * only way in. A failed session lookup answers `503 busy`, not 401.
 */
export const GET = withRouteErrors("GET /api/round-recordings/file", async (request: Request) => {
  const userId = await getUserIdOrUnavailable()
  if (!userId) return NextResponse.json({ error: "Sign in to open round recordings." }, { status: 401 })
  const bucket = getRoundRecordingsBucket()
  if (!bucket) return NextResponse.json({ error: "Recording storage is not configured" }, { status: 503 })

  const key = new URL(request.url).searchParams.get("key") ?? ""
  if (!isOwnRoundFileKey(key, userId)) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const object = await bucket.get(key)
  if (!object) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return new Response(object.body, {
    headers: {
      "Content-Type": object.httpMetadata?.contentType ?? "application/octet-stream",
      "Content-Length": String(object.size),
      "Cache-Control": "private, no-store",
    },
  })
})
