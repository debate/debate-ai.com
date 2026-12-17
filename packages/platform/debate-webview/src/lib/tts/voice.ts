/**
 * @fileoverview Model text-to-speech for the card editor's Read aloud button
 * and the docs Voice buttons (`/api/tts`).
 *
 * **Kokoro is the default everywhere.** Kokoro runs in the reader's browser
 * (packages/research/debate-editor `kokoro-browser-tts.ts`); when a request reaches
 * `/api/tts` it is spoken by QwkSearch's Kokoro, never by Deepgram.
 *
 * **Deepgram Aura is opt-in and capped.** Only a request with
 * `provider: "deepgram"` (a Cloudflare voice picked in Settings) may use
 * Workers AI Aura (`@cf/deepgram/aura-1`), run through the Worker's `AI`
 * binding when one is bound, else through the Cloudflare REST API when
 * `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_API_TOKEN` are set. Each account
 * gets `AURA_DAILY_LIMIT` Aura calls per UTC day (`apps/debate-web/lib/tts/aura-usage.ts`);
 * past that, a signed-out reader, or any Aura failure, the request is spoken
 * by Kokoro instead, with no error.
 *
 * - **QwkSearch** — `POST {QWKSEARCH_ORIGIN}/api/agent/voice` with
 *   `{ text, provider: "kokoro", voice? }`, answering `audio/wav`. A signed-in
 *   user who linked QwkSearch (settings → Research) calls it with their own
 *   key (`X-API-Key`); everyone else is a QwkSearch guest, limited to 10 a day
 *   (a `429`).
 *
 * Everything here is pure so it can be tested without the Worker.
 */

export type TtsProvider = "kokoro" | "deepgram"
export type TtsRoute = "auto" | "cloudflare" | "qwksearch"
export type TtsBackend = "cloudflare" | "qwksearch"

export const TTS_PROVIDERS: readonly TtsProvider[] = ["kokoro", "deepgram"]
export const TTS_ROUTES: readonly TtsRoute[] = ["auto", "cloudflare", "qwksearch"]

/** Deepgram Aura calls one account may make per UTC day through Workers AI. */
export const AURA_DAILY_LIMIT = 20

/** Longest text spoken in one request; a card's highlighted text fits easily. */
export const MAX_TTS_CHARS = 5000

/** Workers AI's Deepgram Aura model. */
export const CLOUDFLARE_TTS_MODEL = "@cf/deepgram/aura-1"
/** Aura's speakers; a voice outside this list falls back to the default. */
export const AURA_SPEAKERS = [
  "angus",
  "asteria",
  "arcas",
  "orion",
  "orpheus",
  "athena",
  "luna",
  "zeus",
  "perseus",
  "helios",
  "hera",
  "stella",
] as const
export const DEFAULT_AURA_SPEAKER = "asteria"

export interface TtsRequest {
  text: string
  provider: TtsProvider
  voice: string
  route: TtsRoute
}

/** Validates a `/api/tts` body; returns an error message instead when it is unusable. */
export function parseTtsRequest(body: unknown): TtsRequest | { error: string } {
  if (!body || typeof body !== "object") return { error: "Expected a JSON body." }
  const raw = body as Record<string, unknown>
  const text = typeof raw.text === "string" ? raw.text.replace(/\s+/g, " ").trim() : ""
  if (!text) return { error: "Nothing to read." }
  const provider = TTS_PROVIDERS.includes(raw.provider as TtsProvider) ? (raw.provider as TtsProvider) : "kokoro"
  const route = TTS_ROUTES.includes(raw.route as TtsRoute) ? (raw.route as TtsRoute) : "auto"
  const voice = typeof raw.voice === "string" ? raw.voice.trim().slice(0, 64) : ""
  return { text: text.slice(0, MAX_TTS_CHARS), provider, voice, route }
}

/**
 * Whether a request asks for Deepgram Aura: only an explicit `deepgram`
 * provider does, and a client that pins the `qwksearch` route never does.
 * Everything else is Kokoro.
 */
export function wantsAura(req: Pick<TtsRequest, "provider" | "route">): boolean {
  return req.provider === "deepgram" && req.route !== "qwksearch"
}

/** `voice` when it is a Kokoro voice id (`af_heart`), else "" so the provider picks its default. */
export function kokoroVoiceOrDefault(voice: string): string {
  return /^[a-z]{2}_[a-z0-9]+$/i.test(voice) ? voice : ""
}

/**
 * The Aura speaker for a requested voice: an Aura name as is, a Deepgram
 * model id (`aura-luna-en`) by its middle part, anything else (a Kokoro
 * voice such as `af_heart`) the default speaker.
 */
export function auraSpeaker(voice: string): string {
  const name = voice.toLowerCase().replace(/^aura-(?:2-)?/, "").replace(/-en$/, "")
  return (AURA_SPEAKERS as readonly string[]).includes(name) ? name : DEFAULT_AURA_SPEAKER
}

/** The JSON body QwkSearch's `/api/agent/voice` takes: always Kokoro, with the voice only when it is a Kokoro one. */
export function qwksearchVoiceBody(req: TtsRequest): string {
  const body: Record<string, string> = { text: req.text, provider: "kokoro" }
  const voice = kokoroVoiceOrDefault(req.voice)
  if (voice) body.voice = voice
  return JSON.stringify(body)
}

/** The Cloudflare REST endpoint that runs `model` on `accountId`. */
export function cloudflareRunUrl(accountId: string, model = CLOUDFLARE_TTS_MODEL): string {
  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`
}

/** True when bytes look like audio rather than a JSON error body. */
export function isAudioContentType(contentType: string | null): boolean {
  return !!contentType && /^audio\//i.test(contentType.trim())
}
