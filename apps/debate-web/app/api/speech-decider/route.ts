import { NextResponse } from "next/server"
import { getUserId } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import { judgeRedoAlternatives } from "@/lib/video-decider/judge-redos"
import { parseDeciderRedoInput } from "@debate-ai/videos/src/lib/speech-decider"

/**
 * POST `DeciderRedoInput` — Perplexity Decider's second opinion on the watch
 * page's Alternatives view: which alternative to a speech is most likely to
 * win, and each version's chance of an affirmative ballot (see
 * `@debate-ai/videos/src/lib/speech-decider.ts`).
 *
 * Signed-in only, like the Alternatives run it follows. Always answers 200
 * with `{ available, judgement | reason }` once the body is valid: Decider is
 * an extra, so when it is unreachable, out of balance or unsure the page keeps
 * its existing numbers. The OpenRouter key (`OPENROUTER_API_KEY`) never leaves
 * the server.
 */
export const POST = withRouteErrors("POST /api/speech-decider", async (req: Request) => {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Sign in to use AI features." }, { status: 401 })

  let payload: unknown
  try {
    payload = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
  }
  const input = parseDeciderRedoInput(payload)
  if (!input) return NextResponse.json({ error: "Send the speech and two to four alternatives." }, { status: 400 })

  return NextResponse.json(await judgeRedoAlternatives(input), { headers: { "Cache-Control": "no-store" } })
})
