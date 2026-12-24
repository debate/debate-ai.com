/**
 * @fileoverview Wires the ported Practice vs AI backend to this app: the
 * signed-in user becomes the round's actor, D1 becomes its store, and the
 * user's own AI key or the site's shared keys (through write-language)
 * become its model.
 *
 * The four `/api/vsbot/*` route handlers all go through `withVsBotBackend`,
 * so auth, store construction and model selection live in one place.
 */

import { NextResponse } from "next/server"
import {
  createGeminiModelClient,
  createPracticeVsAiBackend,
  type DebateActor,
  type ModelClient,
  type PracticeVsAiBackend,
} from "@debate-ai/practice-vs-ai"
import { getEnv } from "@/lib/env"
import { busyResponse } from "@/lib/api/route-errors"
import { getSessionOrUnavailable, type AuthSession } from "@/lib/auth/session"
import { OPENROUTER_FREE_MODEL, cleanApiKey, parseOwnKeyHeader, sharedProviderKeys, type ProviderKey } from "@/lib/ai/provider-key"
import { logAIFailure, writeLanguageChat } from "@/lib/ai/write-language-chat"
import { judgePracticeDebateWithDecider } from "./decider"
import { GUEST_DEBATE_ID_PREFIX, createGuestPracticeVsAiStore, createPracticeVsAiStore } from "./store"

const ANTHROPIC_MODEL = "claude-sonnet-4-6"

/** Room for a judge's JSON scorecard, the longest thing the backend asks for. */
const MAX_OUTPUT_TOKENS = 2048

/** Bot turns are capped at this many words; real constructives need more than Go's 150. */
const MAX_BOT_WORDS = 250

/** One provider key as a `ModelClient`, through write-language like `/api/reason-ai`. */
function writeLanguageModelClient(key: ProviderKey): ModelClient {
  return {
    async generateText(prompt) {
      const reply = await writeLanguageChat({
        key,
        model: key.provider === "openrouter" ? OPENROUTER_FREE_MODEL : ANTHROPIC_MODEL,
        messages: [{ role: "user", content: prompt }],
        maxTokens: MAX_OUTPUT_TOKENS,
      })
      return reply.text.trim()
    },
  }
}

/**
 * Try each client in order until one answers. A revoked or out-of-credit
 * OpenRouter key used to turn every bot turn into the persona's canned
 * "glitch" line even when an Anthropic key was set; now the next key gets
 * its turn. The last error is rethrown so the backend's in-character
 * fallback still covers the case where every key fails.
 */
export function createFallbackModelClient(clients: ModelClient[]): ModelClient | null {
  if (clients.length === 0) return null
  if (clients.length === 1) return clients[0]
  return {
    async generateText(prompt, signal) {
      let lastError: unknown
      for (const client of clients) {
        try {
          return await client.generateText(prompt, signal)
        } catch (error) {
          lastError = error
          logAIFailure("[practice-vs-ai] model call failed, trying the next key", error)
        }
      }
      throw lastError
    },
  }
}

/**
 * Pick text generation for this request. The caller's own key
 * (`x-user-ai-key`) is used alone when present — they pay for it, and a
 * failure there shouldn't quietly spend the site's key. Otherwise the
 * shared keys in order: OpenRouter, Anthropic, then Gemini (what the Go
 * server ran). `null` keeps the round playable — the personas answer in
 * character with their "my systems are offline" lines.
 */
function resolveModelClient(request: Request): ModelClient | null {
  const own = parseOwnKeyHeader(request)
  if (own) return writeLanguageModelClient(own)

  const clients = sharedProviderKeys().map(writeLanguageModelClient)
  const geminiKey = cleanApiKey(getEnv("GEMINI_API_KEY"))
  if (geminiKey) clients.push(createGeminiModelClient({ apiKey: geminiKey }))

  if (clients.length === 0) {
    console.warn("[practice-vs-ai] no OPENROUTER_API_KEY, ANTHROPIC_API_KEY or GEMINI_API_KEY; bot replies will be canned")
  }
  return createFallbackModelClient(clients)
}

/** The actor a signed-out player's round runs as; nothing is saved under it. */
export const GUEST_ACTOR: DebateActor = { userId: "guest", email: "" }

export interface VsBotRouteOptions {
  /**
   * Whether this request may still run when the session lookup itself failed,
   * so it's unknown whose round it is and nothing can be saved. Its answer
   * then carries `unsaved: true`. Without it (or when it says no) the route
   * answers `503 busy` before anything runs, and the client tries again.
   */
  canRunUnsaved?: (body: Record<string, unknown>) => boolean
}

/**
 * Resolve the caller, build the backend against their own rows, and run one
 * handler. A signed-out caller plays as a guest: the round runs on the
 * site's shared keys (or their own key) against a store that saves nothing,
 * so prep, the round and the scorecard all work without an account. This
 * used to answer 401, which surfaced in the setup wizard as "Failed to
 * prepare the case: Sign in to practice against an AI opponent." on a page
 * that never offered a sign-in.
 *
 * A session lookup that fails (usually D1 overloaded) is not "signed out":
 * treating it as such ran a signed-in player's round as a guest's, and it was
 * silently never saved. Such a request answers `503 busy` unless
 * `options.canRunUnsaved` allows it or the round is already a guest's.
 */
export async function withVsBotBackend<T>(
  request: Request,
  run: (backend: PracticeVsAiBackend, actor: DebateActor, body: any) => Promise<{ status: number; body: T | { error: string } }>,
  options: VsBotRouteOptions = {},
): Promise<Response> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
  }

  let session: AuthSession | null = null
  let unsaved = false
  try {
    session = await getSessionOrUnavailable()
  } catch {
    // The failure is already logged by the lookup.
    const fields = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {}
    const isGuestRound = typeof fields.debateId === "string" && fields.debateId.startsWith(GUEST_DEBATE_ID_PREFIX)
    if (!isGuestRound) {
      if (!options.canRunUnsaved?.(fields)) return busyResponse()
      unsaved = true
    }
  }
  const userId = session?.user?.id

  const actor: DebateActor = userId ? { userId, email: session?.user.email ?? "" } : GUEST_ACTOR
  const backend = createPracticeVsAiBackend({
    store: userId ? createPracticeVsAiStore(userId) : createGuestPracticeVsAiStore(),
    model: resolveModelClient(request),
    maxBotWords: MAX_BOT_WORDS,
    decider: judgePracticeDebateWithDecider,
  })

  const result = await run(backend, actor, body)
  const answer = unsaved && result.status === 200 ? { ...result.body, unsaved: true } : result.body
  return NextResponse.json(answer, { status: result.status })
}
