import { withVsBotBackend } from "@/lib/practice-vs-ai/backend"

/**
 * POST /api/vsbot/transcript — keep the round's transcript as the user
 * speaks, so a speech given just before leaving is in the account.
 *
 * Not a Go-ported route. A signed-out player's round is kept nowhere, so
 * the guest store answers `{ saved: false }` instead of an error.
 */
export async function POST(request: Request) {
  return withVsBotBackend(request, (backend, actor, body) => backend.saveTranscript(actor, body))
}
