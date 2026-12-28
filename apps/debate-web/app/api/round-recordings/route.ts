import { NextResponse } from "next/server"
import { withRouteErrors } from "@/lib/api/route-errors"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import {
  MAX_UPLOAD_BYTES,
  type RoundRecordingsBucket,
  deleteUserRecording,
  getRoundRecordingsBucket,
  isAllowedContentType,
  isRoundId,
  listFolder,
  listUserRecordings,
  roundFileKey,
  roundFolder,
} from "@/lib/round-recordings/storage"
import { savedRoundTitles } from "@/lib/round-recordings/titles"

/**
 * A round's joined recording in R2 (`lib/round-recordings/storage.ts`), for
 * the signed-in user who recorded it.
 *
 * PUT ?roundId=…&name=round.mp3 — body is the file; returns `{ key }`.
 *   Called only from the "Save to cloud" button of the round recording
 *   dialog; the recorder never uploads on its own.
 * GET ?roundId=… — the user's files for that round: `{ files: [{ key, name, size, uploaded }] }`.
 * GET — every round the user has files for, newest first, each with the title
 *   of the saved round it belongs to (null when that round isn't in the
 *   account): `{ recordings: [{ roundId, title, savedAt, size, clips, audioKey, complete }] }`.
 * DELETE ?roundId=… — deletes every file of that round; `{ deleted: <count> }`,
 *   0 when there was nothing left to delete.
 *
 * A failed session lookup answers `503 busy` (not 401) and saves
 * or deletes nothing.
 */
type Resolved =
  | { error: Response }
  | { userId: string; bucket: RoundRecordingsBucket; roundId: string; name: string }

async function resolve(request: Request): Promise<Resolved> {
  const userId = await getUserIdOrUnavailable()
  if (!userId) return { error: NextResponse.json({ error: "Sign in to use your saved round recordings." }, { status: 401 }) }
  const bucket = getRoundRecordingsBucket()
  if (!bucket) {
    return {
      error: NextResponse.json(
        { error: "Recording storage is not configured", details: "Bind an R2 bucket as ROUND_RECORDINGS in wrangler.jsonc." },
        { status: 503 },
      ),
    }
  }
  const params = new URL(request.url).searchParams
  return { userId, bucket, roundId: params.get("roundId") ?? "", name: params.get("name") ?? "" }
}

export const PUT = withRouteErrors("PUT /api/round-recordings", async (request: Request) => {
  const resolved = await resolve(request)
  if ("error" in resolved) return resolved.error
  const { userId, bucket, roundId, name } = resolved

  const key = roundFileKey(userId, roundId, name)
  if (!key) return NextResponse.json({ error: "Invalid round id or file name." }, { status: 400 })
  const contentType = request.headers.get("content-type")
  if (!isAllowedContentType(contentType)) {
    return NextResponse.json({ error: "Only audio, video, captions and JSON files can be saved." }, { status: 415 })
  }
  const length = Number(request.headers.get("content-length") ?? "0")
  if (length > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "File too large." }, { status: 413 })
  if (!request.body) return NextResponse.json({ error: "Empty body." }, { status: 400 })

  // Buffered rather than streamed: R2's put needs a known length, and a
  // chunked browser upload doesn't always send Content-Length.
  const body = await request.arrayBuffer()
  if (body.byteLength === 0) return NextResponse.json({ error: "Empty body." }, { status: 400 })
  if (body.byteLength > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "File too large." }, { status: 413 })
  await bucket.put(key, body, { httpMetadata: { contentType: contentType ?? undefined } })
  return NextResponse.json({ key })
})

export const GET = withRouteErrors("GET /api/round-recordings", async (request: Request) => {
  const resolved = await resolve(request)
  if ("error" in resolved) return resolved.error
  const { userId, bucket, roundId } = resolved

  if (!new URL(request.url).searchParams.has("roundId")) {
    const recordings = await listUserRecordings(bucket, userId)
    const titles = await savedRoundTitles(userId, recordings.map((recording) => recording.roundId))
    return NextResponse.json({
      recordings: recordings.map((recording) => ({ ...recording, title: titles.get(recording.roundId) ?? null })),
    })
  }

  if (!isRoundId(roundId)) return NextResponse.json({ error: "Invalid round id." }, { status: 400 })
  const files = await listFolder(bucket, roundFolder(userId, roundId))
  return NextResponse.json({ files })
})

export const DELETE = withRouteErrors("DELETE /api/round-recordings", async (request: Request) => {
  const resolved = await resolve(request)
  if ("error" in resolved) return resolved.error
  const { userId, bucket, roundId } = resolved
  if (!isRoundId(roundId)) return NextResponse.json({ error: "Invalid round id." }, { status: 400 })
  return NextResponse.json({ deleted: await deleteUserRecording(bucket, userId, roundId) })
})
