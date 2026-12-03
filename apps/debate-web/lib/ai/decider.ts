/**
 * @fileoverview Typed client for OpenRouter's Decisions endpoint, built for
 * Perplexity's Decider V1.3. Decider is not a chat model: it is called over
 * REST (`POST /api/alpha/decisions`) with a `state` and typed `questions`
 * (`noul` = probability of yes, `choice` = a probability per option, `score` =
 * a probability per ordered level) and answers each question with
 * probabilities, never text.
 *
 * `decide()` is the one wrapper every Decider feature goes through:
 *
 *   - **Retry with backoff** on 429 and 502 (and the other transient gateway
 *     statuses, see {@link RETRYABLE_STATUSES}, and network errors), honouring
 *     `Retry-After`.
 *   - **Flash on the last attempt.** Attempts go to {@link DECIDER_PRIMARY_MODEL};
 *     the final one goes to {@link DECIDER_FLASH_MODEL}.
 *   - **Never throws.** A failure comes back as `{ ok: false, error }`, so the
 *     caller falls back to its existing behavior. A 402 (negative balance,
 *     which blocks `:free` models too) is not retried, since the flash model is
 *     blocked by it as well.
 *
 * The key is read server-side only (`OPENROUTER_API_KEY`, see
 * {@link resolveDeciderKey}) and is never part of a response or a log line.
 *
 * Decider has no published calibration, so its probabilities are not trusted
 * as they come. {@link routeByThreshold} turns a distribution into either a
 * "use Decider" or a "use the default behavior / a human" route against a
 * threshold kept in {@link DECIDER_THRESHOLDS}; those numbers are starting
 * points to be tuned against real rounds, not measured values.
 * @module lib/ai/decider
 */

import { getEnv } from "@/lib/env"
import { cleanApiKey } from "@/lib/ai/provider-key"

export const DECIDER_ENDPOINT = "https://openrouter.ai/api/alpha/decisions"
export const DECIDER_PRIMARY_MODEL = "perplexity/pplx-decider-v1.3:free"
export const DECIDER_FLASH_MODEL = "perplexity/pplx-decider-flash-v1.3:free"

/** Statuses worth asking again for: rate limiting and transient gateway faults. */
export const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([429, 502, 503, 524, 529])

/**
 * Minimum top probability before a feature follows Decider instead of its
 * default behavior (or a human). Uncalibrated starting points: Decider's
 * probabilities are not known to match real frequencies, so these are set
 * deliberately high and should be tuned against labelled rounds.
 */
export const DECIDER_THRESHOLDS = {
  /**
   * Marking a rebuttal alternative for a judge: the best alternative's chance
   * of winning that judge's ballot for the speaker's side.
   */
  rebuttalPick: 0.6,
  /**
   * Flagging a rebuttal alternative where Decider and the LLM land on opposite
   * sides of 50% for a judge: how far apart (0-1) their chances must be.
   */
  rebuttalDisagreement: 0.3,
  /** Calling a finished practice debate for the user or the bot. */
  practiceWinner: 0.7,
  /** Naming one of five performance levels for the user in a practice debate. */
  practicePerformance: 0.4,
} as const

export type DeciderQuestion =
  | { type: "noul"; instructions?: string; criteria?: { true?: string; false?: string } }
  | { type: "choice"; instructions?: string; criteria: Record<string, string> }
  | { type: "score"; instructions?: string; criteria: string[] }

export type DeciderState = string | Record<string, unknown> | unknown[]

export interface DeciderNoulAnswer {
  type: "noul"
  /** Probability of yes, 0-1. */
  noul: number
  confidence?: number
}

export interface DeciderChoiceAnswer {
  type: "choice"
  choice: string
  /** Probability per option key, 0-1. */
  probabilities?: Record<string, number>
  confidence?: number
}

export interface DeciderScoreAnswer {
  type: "score"
  /** Probability-weighted level, 0-based. */
  score: number
  legend?: Record<string, unknown>
  /** Probability per level index, 0-1. */
  probabilities?: Record<string, number>
  confidence?: number
}

export interface DeciderRefusalAnswer {
  type: "refusal"
}

export type DeciderAnswer = DeciderNoulAnswer | DeciderChoiceAnswer | DeciderScoreAnswer | DeciderRefusalAnswer

/** The response, per OpenRouter's Decisions API reference. */
export interface DecisionsResponse {
  id?: string
  model: string
  provider?: string
  answers: Record<string, DeciderAnswer>
  usage?: Record<string, unknown>
}

export type DeciderErrorKind =
  | "no-key"
  /** 402: the account balance is negative, which blocks `:free` models too. */
  | "payment-required"
  | "rate-limited"
  | "unauthorized"
  | "bad-request"
  | "upstream"
  | "network"
  | "invalid-response"

export interface DeciderError {
  kind: DeciderErrorKind
  status?: number
  message: string
  attempts: number
}

export type DecideResult =
  | {
      ok: true
      response: DecisionsResponse
      /** The model that actually answered. */
      model: string
      attempts: number
      /** Whether the answer came from the flash model rather than the primary. */
      fellBack: boolean
    }
  | { ok: false; error: DeciderError }

export interface DecideOptions {
  state: DeciderState
  questions: Record<string, DeciderQuestion>
  /** Defaults to {@link resolveDeciderKey}. */
  apiKey?: string | null
  /** Total tries, the last of them on the flash model. Default 3. */
  maxAttempts?: number
  /** First backoff delay; doubles each retry. Default 400 ms. */
  baseDelayMs?: number
  /** Longest single wait, including a server's `Retry-After`. Default 4 s. */
  maxDelayMs?: number
  /** Per-attempt timeout. Default 25 s. */
  timeoutMs?: number
  signal?: AbortSignal
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  /** Receives each parsed raw JSON body, for logging the response shape. */
  onRawResponse?: (raw: unknown, meta: { model: string; status: number }) => void
}

/** The server-side key: `OPENROUTER_API_KEY`, cleaned of quotes and a stray `Bearer `. */
export function resolveDeciderKey(): string | null {
  return cleanApiKey(getEnv("OPENROUTER_API_KEY")) ?? null
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isProbability(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1
}

function parseProbabilities(value: unknown): Record<string, number> | undefined {
  if (!isRecord(value)) return undefined
  const out: Record<string, number> = {}
  for (const [key, p] of Object.entries(value)) {
    if (!isProbability(p)) return undefined
    out[key] = p
  }
  return out
}

function parseAnswer(value: unknown): DeciderAnswer | null {
  if (!isRecord(value)) return null
  const confidence = isProbability(value.confidence) ? value.confidence : undefined
  switch (value.type) {
    case "noul":
      return isProbability(value.noul) ? { type: "noul", noul: value.noul, confidence } : null
    case "choice":
      return typeof value.choice === "string"
        ? { type: "choice", choice: value.choice, probabilities: parseProbabilities(value.probabilities), confidence }
        : null
    case "score":
      return typeof value.score === "number" && Number.isFinite(value.score)
        ? {
            type: "score",
            score: value.score,
            legend: isRecord(value.legend) ? value.legend : undefined,
            probabilities: parseProbabilities(value.probabilities),
            confidence,
          }
        : null
    case "refusal":
      return { type: "refusal" }
    default:
      return null
  }
}

/**
 * Reads a raw response body as a {@link DecisionsResponse}. An answer that does
 * not match its type is left out rather than failing the whole response, so
 * one bad question does not lose the rest; `null` when there is no `answers`
 * object at all.
 */
export function parseDecisionsResponse(raw: unknown): DecisionsResponse | null {
  if (!isRecord(raw) || !isRecord(raw.answers)) return null
  const answers: Record<string, DeciderAnswer> = {}
  for (const [name, value] of Object.entries(raw.answers)) {
    const answer = parseAnswer(value)
    if (answer) answers[name] = answer
  }
  return {
    id: typeof raw.id === "string" ? raw.id : undefined,
    model: typeof raw.model === "string" ? raw.model : "",
    provider: typeof raw.provider === "string" ? raw.provider : undefined,
    answers,
    usage: isRecord(raw.usage) ? raw.usage : undefined,
  }
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const body: unknown = await res.json()
    if (isRecord(body)) {
      if (isRecord(body.error) && typeof body.error.message === "string") return body.error.message
      if (typeof body.error === "string") return body.error
      if (typeof body.message === "string") return body.message
    }
  } catch {
    // Not JSON; the status is the message.
  }
  return `Decisions request failed (${res.status}).`
}

function kindForStatus(status: number): DeciderErrorKind {
  if (status === 402) return "payment-required"
  if (status === 429) return "rate-limited"
  if (status === 401 || status === 403) return "unauthorized"
  if (status >= 400 && status < 500) return "bad-request"
  return "upstream"
}

function retryAfterMs(res: Response): number | null {
  const header = res.headers.get("retry-after")
  if (!header) return null
  const seconds = Number(header)
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null
}

/**
 * Asks Decider typed questions about `state`. Resolves with the parsed answers
 * or a described failure; never rejects. See the module comment for the retry
 * and fallback rules.
 */
export async function decide(options: DecideOptions): Promise<DecideResult> {
  const apiKey = options.apiKey === undefined ? resolveDeciderKey() : options.apiKey
  const maxAttempts = Math.max(1, Math.floor(options.maxAttempts ?? 3))
  if (!apiKey) {
    return { ok: false, error: { kind: "no-key", message: "OPENROUTER_API_KEY is not configured.", attempts: 0 } }
  }
  const doFetch = options.fetch ?? fetch
  const sleep = options.sleep ?? defaultSleep
  const baseDelay = options.baseDelayMs ?? 400
  const maxDelay = options.maxDelayMs ?? 4000
  const timeoutMs = options.timeoutMs ?? 25_000

  let last: DeciderError = { kind: "upstream", message: "No attempt was made.", attempts: 0 }
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const model = attempt === maxAttempts && maxAttempts > 1 ? DECIDER_FLASH_MODEL : DECIDER_PRIMARY_MODEL
    if (options.signal?.aborted) {
      return { ok: false, error: { kind: "network", message: "The request was aborted.", attempts: attempt - 1 } }
    }
    let wait = Math.min(maxDelay, baseDelay * 2 ** (attempt - 1))
    let retryable = false

    const timeout = new AbortController()
    const timer = setTimeout(() => timeout.abort(), timeoutMs)
    const onAbort = () => timeout.abort()
    options.signal?.addEventListener("abort", onAbort, { once: true })
    try {
      const res = await doFetch(DECIDER_ENDPOINT, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model, state: options.state, questions: options.questions }),
        signal: timeout.signal,
      })
      if (res.ok) {
        let raw: unknown
        try {
          raw = await res.json()
        } catch {
          raw = null
        }
        options.onRawResponse?.(raw, { model, status: res.status })
        const response = parseDecisionsResponse(raw)
        if (!response) {
          return { ok: false, error: { kind: "invalid-response", status: res.status, message: "Decider's reply had no answers.", attempts: attempt } }
        }
        return { ok: true, response, model, attempts: attempt, fellBack: model === DECIDER_FLASH_MODEL }
      }
      const message = await errorMessage(res)
      last = { kind: kindForStatus(res.status), status: res.status, message, attempts: attempt }
      // A negative balance blocks :free models as well, so neither retrying nor the flash model can help.
      if (res.status === 402) return { ok: false, error: last }
      retryable = RETRYABLE_STATUSES.has(res.status)
      if (retryable) wait = Math.min(maxDelay, Math.max(wait, retryAfterMs(res) ?? 0))
    } catch (error) {
      if (options.signal?.aborted) {
        return { ok: false, error: { kind: "network", message: "The request was aborted.", attempts: attempt } }
      }
      last = { kind: "network", message: error instanceof Error ? error.message : String(error), attempts: attempt }
      retryable = true
    } finally {
      clearTimeout(timer)
      options.signal?.removeEventListener("abort", onAbort)
    }

    if (!retryable || attempt === maxAttempts) return { ok: false, error: last }
    await sleep(wait)
  }
  return { ok: false, error: last }
}

/** The probability of yes from a `noul` answer, or `null` when it is missing or refused. */
export function noulProbability(answer: DeciderAnswer | undefined): number | null {
  return answer?.type === "noul" ? answer.noul : null
}

/**
 * A `choice` answer as a probability for each of `options`, in order, each
 * missing option as 0 and the whole renormalised to sum to 1. `null` when the
 * answer is missing, refused, or carries no usable probabilities.
 */
export function choiceDistribution(answer: DeciderAnswer | undefined, options: readonly string[]): Record<string, number> | null {
  if (answer?.type !== "choice" || !answer.probabilities) return null
  const raw = options.map((key) => answer.probabilities?.[key] ?? 0)
  const total = raw.reduce((sum, p) => sum + p, 0)
  if (total <= 0) return null
  return Object.fromEntries(options.map((key, i) => [key, raw[i] / total]))
}

export interface ThresholdRoute {
  /** `decider` when its top option clears the threshold; `default` otherwise. */
  route: "decider" | "default"
  top: { key: string; probability: number } | null
  threshold: number
}

/**
 * Decider's probabilities are uncalibrated, so a feature follows it only when
 * the most likely option reaches `threshold`; below that, or with no
 * distribution at all, it keeps its default behavior (or a human review).
 */
export function routeByThreshold(distribution: Record<string, number> | null, threshold: number): ThresholdRoute {
  let top: ThresholdRoute["top"] = null
  for (const [key, probability] of Object.entries(distribution ?? {})) {
    if (!top || probability > top.probability) top = { key, probability }
  }
  return { route: top && top.probability >= threshold ? "decider" : "default", top, threshold }
}
