import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth/session"
import { getEnv } from "@/lib/env"
import { getCloudflareContext, getDBFromContext } from "@/lib/database/context"
import { qwksearchOrigin } from "@debate-ai/qwksearch/lib/connect"
import { loadConnection } from "@/lib/qwksearch/store"
import { AURA_DAILY_LIMIT, consumeAuraCall, releaseAuraCall, type AuraQuota } from "@/lib/tts/aura-usage"
import {
  CLOUDFLARE_TTS_MODEL,
  auraSpeaker,
  cloudflareRunUrl,
  isAudioContentType,
  parseTtsRequest,
  qwksearchVoiceBody,
  wantsAura,
  type TtsBackend,
  type TtsRequest,
} from "@debate-ai/webview/lib/tts/voice"

/**
 * POST { text, provider?: "kokoro" | "deepgram", voice?, route?: "auto" |
 * "cloudflare" | "qwksearch" } → the spoken text as audio bytes, for the card
 * editor's Read aloud button and the docs Voice buttons. See
 * `packages/platform/debate-webview/src/lib/tts/voice.ts` for the request rules.
 *
 * **Kokoro is the default.** A request is spoken by QwkSearch's Kokoro unless
 * it asks for Deepgram Aura (`provider: "deepgram"`, a Cloudflare voice picked
 * in Settings). Aura runs on this site's Cloudflare Workers AI, so it is for
 * signed-in accounts, and each account gets `AURA_DAILY_LIMIT` (20) Aura calls
 * per UTC day (`lib/tts/aura-usage.ts`). A signed-out reader, an account past
 * its limit, an unconfigured Workers AI or a failed Aura call is spoken by
 * Kokoro instead, with no error. Aura responses carry `X-TTS-Aura-Limit` and
 * `X-TTS-Aura-Remaining`; `X-TTS-Provider` says which voice spoke.
 *
 * Errors are JSON `{ error }`: `429` when QwkSearch's guest limit (10 a day)
 * is spent, so the client can retry straight from the browser on the visitor's
 * own guest allowance (or on-device Kokoro); `503` when no voice could answer
 * (the reason is logged). The client falls back to the browser's built-in
 * speech on any.
 */
export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Expected a JSON body." }, { status: 400 })
  }
  const parsed = parseTtsRequest(body)
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })

  const session = await getSession().catch(() => null)
  const userId = session?.user?.id ?? null
  let lastError = "Text-to-speech is unavailable."
  let quota: AuraQuota | null = null

  if (wantsAura(parsed) && userId) {
    const aura = await speakAuraWithinLimit(parsed, userId)
    quota = aura.quota
    if (aura.response) return audioResponse(aura.response, "cloudflare", "deepgram", quota)
    if (aura.error) lastError = aura.error
  }

  try {
    const res = await speakQwkSearch(parsed, userId)
    if (res.status === 429) {
      console.warn("[tts] QwkSearch's daily limit is used up.")
      return NextResponse.json({ error: "QwkSearch's daily text-to-speech limit is used up." }, { status: 429 })
    }
    if (res.ok && isAudioContentType(res.headers.get("content-type"))) {
      return audioResponse(res, "qwksearch", "kokoro", quota)
    }
    lastError = `qwksearch answered ${res.status}.`
    console.warn(`[tts] qwksearch answered ${res.status}:`, (await res.text().catch(() => "")).slice(0, 300))
  } catch (error) {
    console.warn("[tts] qwksearch failed:", error)
    lastError = "qwksearch is unreachable."
  }

  console.warn(`[tts] no backend answered: ${lastError}`)
  return NextResponse.json({ error: lastError }, { status: 503 })
}

/**
 * Deepgram Aura on Workers AI for `userId`, if the account still has an Aura
 * call today. Returns no `response` (and the caller speaks Kokoro) when the
 * limit is spent, the usage count could not be read, Workers AI isn't
 * configured or the call failed; a call that failed is given back.
 */
async function speakAuraWithinLimit(
  req: TtsRequest,
  userId: string,
): Promise<{ response: Response | null; quota: AuraQuota | null; error?: string }> {
  if (!auraConfigured()) {
    return { response: null, quota: null, error: "Cloudflare read-aloud isn't configured (no AI binding or API token)." }
  }
  let db: Awaited<ReturnType<typeof getDBFromContext>>
  let quota: AuraQuota
  try {
    db = await getDBFromContext()
    quota = await consumeAuraCall(db, userId)
  } catch (error) {
    // Without a count the cap can't be enforced, so Aura stays off rather than uncapped.
    console.warn("[tts] couldn't check the Aura daily limit; using Kokoro:", error)
    return { response: null, quota: null }
  }
  if (!quota.allowed) return { response: null, quota }

  let error: string | undefined
  try {
    const res = await speakCloudflare(req)
    if (!res) {
      error = "Cloudflare read-aloud isn't configured (no AI binding or API token)."
    } else if (res.ok && isAudioContentType(res.headers.get("content-type"))) {
      return { response: res, quota }
    } else {
      error = `cloudflare answered ${res.status}.`
      console.warn(`[tts] cloudflare answered ${res.status}:`, (await res.text().catch(() => "")).slice(0, 300))
    }
  } catch (caught) {
    console.warn("[tts] cloudflare failed:", caught)
    error = "cloudflare is unreachable."
  }
  await releaseAuraCall(db, userId).catch((releaseError) => console.warn("[tts] couldn't release an Aura call:", releaseError))
  return { response: null, quota: { ...quota, used: quota.used - 1, remaining: quota.remaining + 1 }, error }
}

function audioResponse(res: Response, backend: TtsBackend, provider: "kokoro" | "deepgram", quota: AuraQuota | null): Response {
  const headers: Record<string, string> = {
    "Content-Type": res.headers.get("content-type") ?? "audio/mpeg",
    "Cache-Control": "no-store",
    "X-TTS-Backend": backend,
    "X-TTS-Provider": provider,
  }
  if (quota) {
    headers["X-TTS-Aura-Limit"] = String(AURA_DAILY_LIMIT)
    headers["X-TTS-Aura-Remaining"] = String(quota.remaining)
  }
  return new Response(res.body, { status: 200, headers })
}

/** QwkSearch's Kokoro, as the user's linked account when there is one, else as a guest. */
async function speakQwkSearch(req: TtsRequest, userId: string | null): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "audio/*" }
  if (userId) {
    const connection = await loadConnection(userId).catch(() => null)
    if (connection?.apiKey) headers["X-API-Key"] = connection.apiKey
  }
  return fetch(new URL("/api/agent/voice", qwksearchOrigin(getEnv("QWKSEARCH_ORIGIN"))), {
    method: "POST",
    headers,
    body: qwksearchVoiceBody(req),
  })
}

interface AiBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>
}

/** Whether Workers AI can be reached: the `AI` binding, or an account id and API token for the REST API. */
function auraConfigured(): boolean {
  const ai = getCloudflareContext()?.env?.AI as AiBinding | undefined
  if (ai && typeof ai.run === "function") return true
  return !!getEnv("CLOUDFLARE_ACCOUNT_ID") && !!getEnv("CLOUDFLARE_AI_API_TOKEN")
}

/** Workers AI Aura through the `AI` binding, else the REST API; null when neither is configured. */
async function speakCloudflare(req: TtsRequest): Promise<Response | null> {
  const input = { text: req.text, speaker: auraSpeaker(req.voice) }
  const ai = getCloudflareContext()?.env?.AI as AiBinding | undefined
  if (ai && typeof ai.run === "function") {
    const out = await ai.run(CLOUDFLARE_TTS_MODEL, input)
    return new Response(toAudioBody(out), { headers: { "Content-Type": "audio/mpeg" } })
  }
  const accountId = getEnv("CLOUDFLARE_ACCOUNT_ID")
  const token = getEnv("CLOUDFLARE_AI_API_TOKEN")
  if (!accountId || !token) return null
  return fetch(cloudflareRunUrl(accountId), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(input),
  })
}

/** The binding answers a stream or bytes; some TTS models answer `{ audio: base64 }`. */
function toAudioBody(out: unknown): BodyInit {
  if (out instanceof ReadableStream || out instanceof ArrayBuffer || out instanceof Uint8Array) return out as BodyInit
  const audio = (out as { audio?: unknown } | null)?.audio
  if (typeof audio === "string") return Uint8Array.from(atob(audio), (c) => c.charCodeAt(0))
  throw new Error("Workers AI returned no audio.")
}
