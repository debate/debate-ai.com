import { NextResponse } from "next/server"
import { createPracticeVsAiBackend, type DebateActor } from "@debate-ai/practice-vs-ai"
import { withRouteErrors } from "@/lib/api/route-errors"
import { getSessionOrUnavailable } from "@/lib/auth/session"
import { createPracticeVsAiStore } from "@/lib/practice-vs-ai/store"

/**
 * GET /api/vsbot/history?id=<debateId> — one of the signed-in user's saved
 * rounds (`{ debate }`), 404 when they have none with that id. Debate
 * History asks for it when a `?debate=` link names a round older than the
 * pages it loads on its own.
 *
 * GET /api/vsbot/history[?cursor=] — the signed-in user's past Practice vs AI
 * debates, newest first, 50 per page (`{ debates, nextCursor? }`; pass
 * `nextCursor` back as `?cursor=` for older rounds, 400 for a cursor the
 * store can't read), full transcript included (a round's history is small enough
 * that a second "get one" route to defer it isn't worth the extra request).
 *
 * Not a Go-ported route — added so a returning user can browse rounds that
 * were already being saved to `practice_vs_ai_debates` with nowhere to view
 * them. Goes through `createPracticeVsAiBackend`'s `listDebates` (with
 * `model: null`, since listing never calls the model) rather than the store
 * directly, so the same handler is covered by
 * `packages/practice/debate-round-practice-ai/test/handlers.test.ts` against the
 * in-memory store.
 */
async function handleGet(request: Request) {
  const session = await getSessionOrUnavailable()
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in to view your debate history." }, { status: 401 })
  }

  const actor: DebateActor = { userId: session.user.id, email: session.user.email ?? "" }
  const backend = createPracticeVsAiBackend({ store: createPracticeVsAiStore(session.user.id), model: null })
  const params = new URL(request.url).searchParams
  const result = params.has("id")
    ? await backend.getHistoryDebate(actor, params.get("id"))
    : await backend.listDebates(actor, { cursor: params.get("cursor") })
  return NextResponse.json(result.body, { status: result.status })
}

/**
 * DELETE /api/vsbot/history?id=<debateId> — remove one of the signed-in
 * user's saved Practice vs AI rounds from `practice_vs_ai_debates` (Debate
 * History's **Remove from account**). 404 when the user has no round with
 * that id. Same `createPracticeVsAiBackend` path as `GET`, so the handler is
 * covered against the in-memory store too.
 */
async function handleDelete(request: Request) {
  const session = await getSessionOrUnavailable()
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in to manage your debate history." }, { status: 401 })
  }

  const actor: DebateActor = { userId: session.user.id, email: session.user.email ?? "" }
  const backend = createPracticeVsAiBackend({ store: createPracticeVsAiStore(session.user.id), model: null })
  const result = await backend.deleteDebate(actor, new URL(request.url).searchParams.get("id"))
  return NextResponse.json(result.body, { status: result.status })
}

/**
 * PATCH /api/vsbot/history — `{ debateId, docId }`: remember the REASON doc
 * (a `documents` row in the caller's own files) one of their rounds was
 * saved as, so Debate History's **Open as doc** reopens it instead of making
 * another file. 400 for a bad body, 404 when the round or the file isn't the
 * caller's. Same `createPracticeVsAiBackend` path as `GET`.
 */
async function handlePatch(request: Request) {
  const session = await getSessionOrUnavailable()
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in to manage your debate history." }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid request: expected a JSON body" }, { status: 400 })
  }

  const actor: DebateActor = { userId: session.user.id, email: session.user.email ?? "" }
  const backend = createPracticeVsAiBackend({ store: createPracticeVsAiStore(session.user.id), model: null })
  const result = await backend.linkDebateDoc(actor, typeof body === "object" && body !== null ? body : null)
  return NextResponse.json(result.body, { status: result.status })
}

// A failed session lookup answers `503 busy` rather than 401, which told a
// signed-in user to sign in to see the rounds they already have.
export const GET = withRouteErrors("GET /api/vsbot/history", handleGet)
export const DELETE = withRouteErrors("DELETE /api/vsbot/history", handleDelete)
export const PATCH = withRouteErrors("PATCH /api/vsbot/history", handlePatch)
