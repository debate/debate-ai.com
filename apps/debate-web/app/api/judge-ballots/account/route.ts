import { NextResponse } from "next/server"
import { withRouteErrors } from "@/lib/api/route-errors"
import { getSession } from "@/lib/auth/session"
import { getDBFromContext } from "@/lib/database/context"
import { checkBallotAccount, createD1BallotStore, tabroomBallotUrl } from "@/lib/tournaments/judge-ballots"
import { userTabroomLoginStatus } from "@/lib/user-tabroom-login"

/**
 * GET — whether the visitor can submit a ballot: their signed-in email, the
 * hosted Tabroom person with that email (if any), whether forwarding to
 * Tabroom is configured, and whether a Tabroom login is saved under Settings.
 * The Ballot modal reads it before showing the form.
 */
export const GET = withRouteErrors("GET /api/judge-ballots/account", async () => {
  const session = await getSession()
  const db = await getDBFromContext()
  const login = session ? await userTabroomLoginStatus(db, session.user.id) : null
  const check = await checkBallotAccount(
    session ? { id: session.user.id, email: session.user.email, name: session.user.name } : null,
    createD1BallotStore(db),
    tabroomBallotUrl() !== null,
    login ? { email: login.email, configured: login.configured } : { email: null, configured: false },
  )
  return NextResponse.json(check, { headers: { "cache-control": "no-store" } })
})
