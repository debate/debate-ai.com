import { getDBFromContext } from "@/lib/database/context"
import { getSessionOrUnavailable, SessionUnavailableError } from "@/lib/auth/session"
import { handleCollabRelay } from "@/lib/collab-relay/handler"
import { busyResponse } from "@/lib/api/route-errors"

/**
 * The Debate Editor's collaboration relay — card sharing and real-time
 * co-editing through the signed-in account (see lib/collab-relay/handler.ts
 * for the endpoints and who may call them).
 *
 * Session lookup uses `getSessionOrUnavailable`: a failed lookup (D1 busy)
 * must answer 503, not 401. The editor treats 401 as "signed out" and used
 * to surface "the relay rejected your credentials" for a user who was
 * actually signed in. The lookup also ignores the editor's `account-session`
 * marker bearer so the session cookie still authorizes the request.
 */
async function handle(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params
  let session
  try {
    session = await getSessionOrUnavailable()
  } catch (error) {
    if (error instanceof SessionUnavailableError) return busyResponse()
    throw error
  }
  const db = await getDBFromContext()
  const user = session ? { id: session.user.id, email: session.user.email, name: session.user.name } : null
  return handleCollabRelay(req, path ?? [], { db, user })
}

export const GET = handle
export const POST = handle
export const DELETE = handle
