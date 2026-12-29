/**
 * @fileoverview Browser client for the vs-bot endpoints — the port of the
 * upstream `frontend/src/services/vsbot.ts`.
 *
 * Two things changed from upstream. The base URL is no longer read from
 * `import.meta.env.VITE_BASE_URL`, since this runs under Next.js: it
 * defaults to the app's own `/api/vsbot` routes and is overridable per call.
 * And the bearer token is gone — debate-ai.com authenticates API routes with
 * a session cookie, which `credentials: "include"` already carries.
 *
 * @module client
 */

import type {
  ConcedeRequestBody,
  ConcedeResponse,
  CreateDebateResponse,
  DebateHistoryPage,
  DebateMessage,
  DebateRequestBody,
  DebateVsBotRecord,
  JudgeResponse,
  LinkDebateDocRequestBody,
  PhaseTiming,
  RoundDebriefRecord,
  SaveDebriefRequestBody,
  SaveDebriefResponse,
  SaveTranscriptRequestBody,
  SaveTranscriptResponse,
  StoredPhaseTiming,
} from "../backend/types"
import type { CaseBrief, PrepCard, PrepCaseDocument, PrepareCaseInput } from "../backend/case-prep"

export type { DebateHistoryPage, DebateMessage, PhaseTiming, DebateVsBotRecord, RoundDebriefRecord, SaveDebriefResponse }

/** Where the vs-bot routes are mounted in the host app. */
export const DEFAULT_VSBOT_BASE_URL = "/api/vsbot"

export interface VsBotClientOptions {
  baseUrl?: string
  signal?: AbortSignal
}

/** The client's create payload — phase timings in the single-duration shape. */
export interface CreateDebateInput extends Omit<DebateRequestBody, "phaseTimings"> {
  phaseTimings?: PhaseTiming[]
}

/** The create response, converted back to the single-duration shape. */
export interface CreateDebateResult extends Omit<CreateDebateResponse, "phaseTimings"> {
  phaseTimings?: PhaseTiming[]
}

/**
 * Largest body, in bytes, sent with `keepalive`. Browsers refuse keepalive
 * requests once 64 KiB of them are in flight; half leaves room for another.
 */
const MAX_KEEPALIVE_BYTES = 32_000

/** Tries after the first when the host answers `503 busy`. */
const BUSY_RETRIES = 2
/** The wait before a retry when the host names none, and the longest one honoured. */
const DEFAULT_RETRY_AFTER_SECONDS = 5
const MAX_RETRY_AFTER_SECONDS = 10

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal?.reason ?? new DOMException("Aborted", "AbortError"))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort)
      resolve()
    }, ms)
    if (signal?.aborted) onAbort()
    else signal?.addEventListener("abort", onAbort, { once: true })
  })
}

function retryDelayMs(response: Response): number {
  const seconds = Number(response.headers?.get("Retry-After") || DEFAULT_RETRY_AFTER_SECONDS)
  const valid = Number.isFinite(seconds) && seconds >= 0 ? seconds : DEFAULT_RETRY_AFTER_SECONDS
  return Math.min(valid, MAX_RETRY_AFTER_SECONDS) * 1000
}

/**
 * POST one vs-bot request. A `503` with `busy: true` means the host couldn't
 * look up the session and ran nothing, so repeating the request is safe: it is
 * sent again up to {@link BUSY_RETRIES} times. `lastTry` fields are added to
 * the body of the final one.
 */
async function postJson<T>(
  path: string,
  body: object,
  options: VsBotClientOptions & { keepalive?: boolean },
  failure: string,
  lastTry: object = {},
): Promise<T> {
  const baseUrl = options.baseUrl ?? DEFAULT_VSBOT_BASE_URL
  for (let attempt = 0; ; attempt++) {
    const isLastTry = attempt === BUSY_RETRIES
    const response = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(isLastTry ? { ...body, ...lastTry } : body),
      signal: options.signal,
      ...(options.keepalive ? { keepalive: true } : {}),
    })
    if (response.ok) return (await response.json()) as T

    let payload: { error?: string; busy?: boolean } | null = null
    try {
      payload = (await response.json()) as { error?: string; busy?: boolean }
    } catch {
      // A non-JSON error body adds nothing beyond the status.
    }
    if (response.status !== 503 || payload?.busy !== true || isLastTry) {
      throw new Error(`${failure}${payload?.error ? `: ${payload.error}` : ""}`)
    }
    await wait(retryDelayMs(response), options.signal)
  }
}

async function getJson<T>(path: string, options: VsBotClientOptions, failure: string): Promise<T> {
  const baseUrl = options.baseUrl ?? DEFAULT_VSBOT_BASE_URL
  const response = await fetch(`${baseUrl}${path}`, {
    method: "GET",
    credentials: "include",
    signal: options.signal,
  })

  if (!response.ok) {
    let detail = ""
    try {
      const payload = (await response.json()) as { error?: string }
      detail = payload?.error ? `: ${payload.error}` : ""
    } catch {
      // A non-JSON error body adds nothing beyond the status.
    }
    throw new Error(`${failure}${detail}`)
  }

  return (await response.json()) as T
}

/**
 * Start a debate. Converts the UI's one-duration phase timings into the
 * `userTime`/`botTime` pair the backend stores, and converts the response
 * back — the same round trip the upstream service performed.
 */
export async function createDebate(
  data: CreateDebateInput,
  options: VsBotClientOptions = {},
): Promise<CreateDebateResult> {
  const payload: DebateRequestBody = {
    ...data,
    phaseTimings: data.phaseTimings,
  }
  const result = await postJson<CreateDebateResponse>(
    "/create",
    payload,
    options,
    "Failed to create debate",
  )
  return {
    ...result,
    phaseTimings: result.phaseTimings?.map((pt: StoredPhaseTiming) => ({
      name: pt.name,
      time: pt.userTime,
    })),
  }
}

/** Ask the bot for its next turn. */
export async function sendDebateMessage(
  data: CreateDebateInput & { debateId?: string },
  options: VsBotClientOptions = {},
): Promise<{ response: string }> {
  const result = await postJson<{ response: string }>(
    "/debate",
    data,
    options,
    "Failed to send debate message",
  )
  return { response: result.response }
}

/**
 * Keep the round's transcript so far in the signed-in user's account.
 * `keepalive` lets the request finish when the tab closes right after a
 * speech; a transcript too big for that is sent as an ordinary request.
 * Resolves `{ saved: false }` when nothing was written
 * (`SaveTranscriptResponse`).
 */
export async function saveRoundTranscript(
  debateId: string,
  history: DebateMessage[],
  options: VsBotClientOptions = {},
): Promise<SaveTranscriptResponse> {
  const body: SaveTranscriptRequestBody = { debateId, history }
  const keepalive = new TextEncoder().encode(JSON.stringify(body)).length <= MAX_KEEPALIVE_BYTES
  return postJson<SaveTranscriptResponse>("/transcript", body, { ...options, keepalive }, "Failed to save the transcript")
}

/** Concede the round. Counts as a loss, as it did on the Go server. */
export async function concedeDebate(
  debateId: string,
  history: DebateMessage[] = [],
  options: VsBotClientOptions = {},
): Promise<ConcedeResponse> {
  const body: ConcedeRequestBody = { debateId, history }
  return postJson<ConcedeResponse>("/concede", body, options, "Failed to concede debate")
}

/**
 * Score a finished round. Returns the judge's raw reply, as upstream did.
 * `feedbackStyle` is the coaching style the reasons are worded in
 * (`JudgeRequestBody.feedbackStyle`); omit it for the default voice.
 * When the account stays out of reach the round is still judged, and the reply
 * says `unsaved: true`.
 */
export async function judgeDebate(
  data: { history: DebateMessage[]; debateId?: string; feedbackStyle?: string },
  options: VsBotClientOptions = {},
): Promise<JudgeResponse> {
  return postJson<JudgeResponse>("/judge", data, options, "Failed to judge debate", { allowUnsaved: true })
}

/**
 * Keep a finished round's Coach debrief with the round, replacing any
 * earlier one, so Debate History shows it again. Resolves `{ saved: false }`
 * for a signed-out player's round, which nothing stores, and
 * `{ saved: false, superseded: true }` when the round already keeps a debrief
 * with a later `writtenAt`.
 */
export async function saveRoundDebrief(
  debateId: string,
  debrief: { personaId: string; text: string; writtenAt?: number },
  options: VsBotClientOptions = {},
): Promise<SaveDebriefResponse> {
  const body: SaveDebriefRequestBody = {
    debateId,
    personaId: debrief.personaId,
    text: debrief.text,
    ...(debrief.writtenAt !== undefined ? { writtenAt: debrief.writtenAt } : {}),
  }
  return postJson<SaveDebriefResponse>("/debrief", body, options, "Failed to save the coach debrief")
}

/**
 * The signed-in user's newest page of past debates (up to
 * `DEBATE_HISTORY_PAGE_SIZE`), newest first, full transcript included. Use
 * `listDebateHistoryPage` to reach older rounds.
 */
export async function listDebateHistory(options: VsBotClientOptions = {}): Promise<DebateVsBotRecord[]> {
  return (await listDebateHistoryPage({}, options)).debates
}

/**
 * One page of the signed-in user's past debates, newest first. Pass the
 * previous page's `nextCursor` as `cursor` for the rounds older than it;
 * `nextCursor` is absent on the last page.
 */
export async function listDebateHistoryPage(
  page: { cursor?: string } = {},
  options: VsBotClientOptions = {},
): Promise<DebateHistoryPage> {
  const query = page.cursor ? `?cursor=${encodeURIComponent(page.cursor)}` : ""
  const result = await getJson<DebateHistoryPage>(`/history${query}`, options, "Failed to load debate history")
  const debates = Array.isArray(result?.debates) ? result.debates : []
  return typeof result?.nextCursor === "string" && result.nextCursor
    ? { debates, nextCursor: result.nextCursor }
    : { debates }
}

/**
 * One of the signed-in user's saved rounds by id (`GET /vsbot/history?id=`),
 * full transcript included. Resolves `null` when the account has no round
 * with that id (404); rejects with the server's message on any other
 * failure.
 */
export async function getDebateFromHistory(
  debateId: string,
  options: VsBotClientOptions = {},
): Promise<DebateVsBotRecord | null> {
  const baseUrl = options.baseUrl ?? DEFAULT_VSBOT_BASE_URL
  const response = await fetch(`${baseUrl}/history?id=${encodeURIComponent(debateId)}`, {
    method: "GET",
    credentials: "include",
    signal: options.signal,
  })
  if (response.status === 404) return null
  if (!response.ok) {
    let detail = ""
    try {
      const payload = (await response.json()) as { error?: string }
      detail = payload?.error ? `: ${payload.error}` : ""
    } catch {
      // A non-JSON error body adds nothing beyond the status.
    }
    throw new Error(`Couldn't look up the linked round${detail}`)
  }
  const payload = (await response.json()) as { debate?: DebateVsBotRecord } | null
  return payload?.debate && typeof payload.debate.id === "string" ? payload.debate : null
}

/**
 * Remove one of the signed-in user's saved rounds from their account for
 * good. Rejects with the server's message when it fails — including
 * "This round is no longer in your account." when it was already removed.
 */
export async function deleteDebateFromHistory(debateId: string, options: VsBotClientOptions = {}): Promise<void> {
  const baseUrl = options.baseUrl ?? DEFAULT_VSBOT_BASE_URL
  const response = await fetch(`${baseUrl}/history?id=${encodeURIComponent(debateId)}`, {
    method: "DELETE",
    credentials: "include",
    signal: options.signal,
  })
  if (!response.ok) {
    let detail = ""
    try {
      const payload = (await response.json()) as { error?: string }
      detail = payload?.error ? `: ${payload.error}` : ""
    } catch {
      // A non-JSON error body adds nothing beyond the status.
    }
    throw new Error(`Couldn't remove this round${detail}`)
  }
}

/**
 * Remember the REASON doc a round was saved as, so Debate History's **Open
 * as doc** reopens it next time (`PATCH /vsbot/history`). Resolves `false`
 * when nothing keeps the link (a signed-out player's round); rejects with
 * the server's message otherwise, including when the round or file is no
 * longer in the account.
 */
export async function linkRoundDoc(
  debateId: string,
  docId: number,
  options: VsBotClientOptions = {},
): Promise<boolean> {
  const baseUrl = options.baseUrl ?? DEFAULT_VSBOT_BASE_URL
  const body: LinkDebateDocRequestBody = { debateId, docId }
  const response = await fetch(`${baseUrl}/history`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
    signal: options.signal,
  })
  let payload: { linked?: unknown; error?: unknown } | null = null
  try {
    payload = (await response.json()) as { linked?: unknown; error?: unknown }
  } catch {
    // A non-JSON body adds nothing beyond the status.
  }
  if (!response.ok) {
    const detail = typeof payload?.error === "string" && payload.error ? `: ${payload.error}` : ""
    throw new Error(`Couldn't link this round to its doc${detail}`)
  }
  return payload?.linked === true
}

/** Where the host app's REASON document collection is mounted. */
export const DEFAULT_DOCS_URL = "/api/doc/documents"

/** Where a new REASON document opens, by row id (the same link Settings uses). */
export function reasonDocHref(id: number): string {
  return `/reason-editor?doc=${id}`
}

export interface SaveRoundDocOptions {
  /** Defaults to {@link DEFAULT_DOCS_URL}. */
  docsUrl?: string
  signal?: AbortSignal
}

/** A round saved to the user's files: its row id and the editor link. */
export interface SavedRoundDoc {
  id: number
  href: string
}

/**
 * Saves one round as a new HTML document in the signed-in user's files
 * (Debate History's **Open as doc**). Sends `requireAccount: true`, so a
 * session that expired since the list loaded answers 401 rather than leaving
 * the transcript in the shared signed-out file pool. Throws an `Error` whose
 * message says why on any failure, including a reply without a numeric id.
 */
export async function saveRoundAsDoc(
  doc: { title: string; html: string },
  options: SaveRoundDocOptions = {},
): Promise<SavedRoundDoc> {
  const response = await fetch(options.docsUrl ?? DEFAULT_DOCS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ title: doc.title, content: doc.html, format: "html", requireAccount: true }),
    signal: options.signal,
  })
  let payload: { id?: unknown; error?: unknown } | null = null
  try {
    payload = (await response.json()) as { id?: unknown; error?: unknown }
  } catch {
    // A non-JSON body adds nothing beyond the status.
  }
  if (!response.ok) {
    const detail = typeof payload?.error === "string" && payload.error ? `: ${payload.error}` : ""
    throw new Error(`Couldn't save this round to your files${detail}`)
  }
  const id = payload?.id
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) {
    throw new Error("Couldn't save this round to your files: the server didn't return the new file.")
  }
  return { id, href: reasonDocHref(id) }
}

/**
 * Ask the opponent to prep: turns the cards and caselist outlines found for
 * the topic into a case brief for both sides.
 */
export async function prepareCase(data: PrepareCaseInput, options: VsBotClientOptions = {}): Promise<CaseBrief> {
  const result = await postJson<{ brief: CaseBrief }>("/prep", data, options, "Failed to prepare the case")
  return result.brief
}

/** Where the host app's card search is mounted. */
export const DEFAULT_CARD_SEARCH_URL = "/api/search"

const SEARCH_STOPWORDS = new Set(
  "a an and are as at be by do does for from has have how in is it its of on or should that the this to was we what when which who why will with would".split(" "),
)

/**
 * Turn a topic ("Should social media be regulated?") into a card-search
 * query ("social media regulated"): lower-cased, punctuation and filler
 * words dropped, at most six words. The search ranks cards matching more of
 * them higher, so the words that remain are the ones worth matching.
 */
export function topicSearchQuery(topic: string): string {
  return topic
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .split(/\s+/)
    .filter((word) => word.length > 1 && !SEARCH_STOPWORDS.has(word))
    .slice(0, 6)
    .join(" ")
}

const stripHtml = (html: string): string => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()

async function searchResults(url: string, signal?: AbortSignal): Promise<Record<string, unknown>[]> {
  try {
    const response = await fetch(url, { credentials: "include", signal })
    if (!response.ok) return []
    const payload = (await response.json()) as { results?: unknown }
    return Array.isArray(payload.results)
      ? payload.results.filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null)
      : []
  } catch (error) {
    if (signal?.aborted) throw error
    return []
  }
}

const str = (value: unknown): string => (typeof value === "string" ? value : "")

export interface FindPrepEvidenceOptions {
  /** The host app's card search. Defaults to `/api/search`. */
  searchUrl?: string
  signal?: AbortSignal
  maxCards?: number
  maxCases?: number
}

/**
 * The opponent's research: search the card corpus and the caselist
 * outlines for the topic. A failed or rate-limited search yields an empty
 * list rather than an error, so prep still produces a brief.
 */
export async function findPrepEvidence(
  topic: string,
  options: FindPrepEvidenceOptions = {},
): Promise<{ cards: PrepCard[]; cases: PrepCaseDocument[] }> {
  const { searchUrl = DEFAULT_CARD_SEARCH_URL, signal, maxCards = 8, maxCases = 4 } = options
  const q = topicSearchQuery(topic)
  if (!q) return { cards: [], cases: [] }
  const query = encodeURIComponent(q)
  const [cardRows, caseRows] = await Promise.all([
    searchResults(`${searchUrl}?q=${query}`, signal),
    searchResults(`${searchUrl}?q=${query}&searchOutlines=1`, signal),
  ])
  const cards: PrepCard[] = cardRows
    .map((r) => ({
      id: r.id == null ? undefined : String(r.id),
      tag: stripHtml(str(r.tag)),
      cite: str(r.cite_short) || str(r.cite) || undefined,
      excerpt: stripHtml(str(r.summary)).slice(0, 300) || undefined,
      side: str(r.side) || undefined,
    }))
    .filter((c) => c.tag)
    .slice(0, maxCards)
  const cases: PrepCaseDocument[] = caseRows
    .map((r) => ({
      id: r.id == null ? undefined : String(r.id),
      title: str(r.tag),
      owner: str(r.cite_short) || undefined,
      side: str(r.side) || undefined,
    }))
    .filter((c) => c.title)
    .slice(0, maxCases)
  return { cards, cases }
}

/**
 * Fetch the topic catalog from the host's topics endpoint. Returns the array
 * of resolution strings on success, or `null` when the request fails or the
 * response is not a JSON array of strings, so the caller can fall back to the
 * built-in catalog without surfacing an error.
 */
export async function fetchPracticeTopics(
  topicsUrl: string,
  signal?: AbortSignal,
): Promise<string[] | null> {
  try {
    const response = await fetch(topicsUrl, { credentials: "include", signal })
    if (!response.ok) return null
    const payload = await response.json()
    if (!Array.isArray(payload)) return null
    return payload.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
  } catch {
    return null
  }
}
