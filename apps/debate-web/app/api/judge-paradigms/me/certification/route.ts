import { NextRequest, NextResponse } from "next/server"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import { getDBFromContext } from "@/lib/database/context"
import { getCertificationStatus, submitCertificationAttempt } from "@/lib/judge-paradigms/certification"
import { parseCertificationAnswers } from "@debate-ai/tournaments/judge-paradigms/certification"

/**
 * The viewer's judge certification quiz, taken at `/practice/paradigm#certify`.
 *
 * GET — whether they have passed, their last score and attempts.
 * POST { answers: { [questionId]: optionIndex } } — grades every question
 *   server-side, records the attempt, and answers the score, per-question
 *   results and the new standing. A pass shows in the judge dialog's
 *   Qualifications once their Tabroom link is verified.
 */

export const GET = withRouteErrors("GET /api/judge-paradigms/me/certification", async () => {
  const userId = await getUserIdOrUnavailable()
  if (!userId) return NextResponse.json({ error: "Sign in to get certified." }, { status: 401 })
  return NextResponse.json(await getCertificationStatus(await getDBFromContext(), userId))
})

export const POST = withRouteErrors("POST /api/judge-paradigms/me/certification", async (req: NextRequest) => {
  const userId = await getUserIdOrUnavailable()
  if (!userId) return NextResponse.json({ error: "Sign in to get certified." }, { status: 401 })
  let payload: unknown
  try {
    payload = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
  }
  const answers = parseCertificationAnswers(payload)
  if (!answers.ok) return NextResponse.json({ error: answers.error }, { status: 400 })
  return NextResponse.json(await submitCertificationAttempt(await getDBFromContext(), userId, answers.value))
})
