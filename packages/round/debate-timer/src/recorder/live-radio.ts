/**
 * @fileoverview Live round radio: a round with **Live stream** on broadcasts
 * the speaker's voice while their speech timer runs, as short self-contained
 * audio segments, and anyone can tune in from the video library — live, or as
 * a replay afterwards.
 *
 * This module is the shared protocol: the stream id a round gets, the
 * `/api/live-rounds` shapes, where a listener joins a stream, and the
 * segmented recorder the broadcaster uses. The broadcaster (deciding *who*
 * goes on air) is `@debate-ai/round`'s `round/live-broadcast.ts`; the
 * listener is `@debate-ai/videos`' `components/videos/live/`; the server is
 * the app's `/api/live-rounds` (`lib/live-rounds/`).
 *
 * Why segments and not one long recording: a MediaRecorder's timeslice chunks
 * after the first have no container header and can't be played on their own.
 * Restarting the recorder every few seconds gives files that each decode
 * alone, so a listener can join mid-speech and play them one after another,
 * radio style, with nothing but an `<audio>` element.
 *
 * @module recorder/live-radio
 */

/** The API that stores and serves live round streams. */
export const LIVE_ROUNDS_ENDPOINT = "/api/live-rounds"

/** Length of one broadcast segment. Shorter = closer to live, more requests. */
export const LIVE_SEGMENT_MS = 5_000

/** Bitrate of the broadcast — speech only, so 32 kbps Opus is plenty (~4 MB/15 min). */
export const LIVE_AUDIO_BITS_PER_SECOND = 32_000

/** A segment newer than this means someone is speaking right now. */
export const ON_AIR_WINDOW_MS = 20_000

/** Largest segment the server takes (a 5 s segment is ~20 KB; this is generous). */
export const MAX_LIVE_SEGMENT_BYTES = 2 * 1024 * 1024

/** Stream ids: lowercase letters, digits and dashes, from the round's slug. */
const STREAM_ID = /^[a-z0-9](?:[a-z0-9-]{0,118}[a-z0-9])?$/

export function isLiveStreamId(value: unknown): value is string {
  return typeof value === "string" && STREAM_ID.test(value)
}

/** Segment ids: the UUID a broadcaster gives each segment, so sending it again is recognised. */
export function isLiveSegmentId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9-]{8,64}$/.test(value)
}

/**
 * The stream id of a round: its slug ("2025-glenbrooks/lynbrook-bz-monta-ey")
 * flattened to "2025-glenbrooks-lynbrook-bz-monta-ey". Every participant opens
 * the round at the same `/debate/<slug>` link, so they all land on the same
 * stream. Null when the round has no usable slug.
 */
export function liveStreamIdForSlug(slug: string | null | undefined): string | null {
  const id = (slug ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
    .replace(/-+$/g, "")
  return isLiveStreamId(id) ? id : null
}

/** Whether a stream is broadcasting, finished, or switched off by its round. */
export type LiveStreamStatus = "live" | "ended" | "off"

/** One stream as the video library lists it. */
export interface LiveRoundSummary {
  id: string
  title: string
  tournamentName: string
  roundLevel: string
  /** Aff and neg team labels as typed in the round (schools or debaters). */
  aff: string
  neg: string
  status: LiveStreamStatus
  /** The speech heard most recently, when a segment arrived within {@link ON_AIR_WINDOW_MS}. */
  onAirSpeech: string | null
  segmentCount: number
  /** Total broadcast audio, in milliseconds. */
  durationMs: number
  /** ISO time of the stream's creation and last change. */
  createdAt: string
  updatedAt: string
}

/** One stored segment of a stream. */
export interface LiveSegment {
  seq: number
  /** Speech name it belongs to ("1AC", "Aff Constructive"…). */
  speech: string
  durationMs: number
  /** ISO time it was received. */
  createdAt: string
}

/** `GET /api/live-rounds?id=…` — the stream and its segments after `after`. */
export interface LiveRoundDetail {
  stream: LiveRoundSummary
  segments: LiveSegment[]
}

/** What the round tells the server when Live stream is switched on or off. */
export interface LiveRoundRegistration {
  /** The round's slug; the server derives the stream id from it. */
  slug: string
  title: string
  tournamentName: string
  roundLevel: string
  aff: string
  neg: string
  /** Debater entries (emails or names) — the only accounts that may broadcast. */
  debaters: string[]
  /** Judges and spectators — with debaters, the only listeners of a private round. */
  invitees: string[]
  isPrivate: boolean
  enabled: boolean
}

/** The URL a segment streams from. */
export function liveSegmentUrl(id: string, seq: number, endpoint = LIVE_ROUNDS_ENDPOINT): string {
  return `${endpoint}/segment?id=${encodeURIComponent(id)}&seq=${seq}`
}

/** The library page that plays one stream. */
export function liveRoundPagePath(id: string): string {
  return `/videos/live/${encodeURIComponent(id)}`
}

/**
 * Where a listener starts. A replay starts at the top. A live stream starts at
 * the beginning of the speech being given right now — so a listener hears the
 * speech they tuned into from its first word, a few seconds behind live, rather
 * than joining mid-sentence; between speeches it starts at the newest segment.
 */
export function pickTuneInSeq(segments: readonly LiveSegment[], live: boolean): number {
  if (segments.length === 0) return 0
  if (!live) return segments[0].seq
  const last = segments[segments.length - 1]
  let start = segments.length - 1
  while (start > 0 && segments[start - 1].speech === last.speech) start--
  return segments[start].seq
}

/** The first segment of each speech, in broadcast order — the replay's chapter list. */
export function speechChapters(segments: readonly LiveSegment[]): Array<{ speech: string; seq: number }> {
  const chapters: Array<{ speech: string; seq: number }> = []
  for (const segment of segments) {
    if (chapters[chapters.length - 1]?.speech !== segment.speech) chapters.push({ speech: segment.speech, seq: segment.seq })
  }
  return chapters
}

/** "12:05" from milliseconds. */
export function formatBroadcastLength(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`
}

/** The Opus/WebM type the browser can record, else whatever it defaults to. */
export function pickLiveMimeType(isSupported: (type: string) => boolean): string | undefined {
  for (const type of ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm", "audio/mp4"]) {
    try {
      if (isSupported(type)) return type
    } catch {
      // keep looking
    }
  }
  return undefined
}

/** A finished segment, ready to upload. */
export interface RecordedSegment {
  blob: Blob
  durationMs: number
}

/** Just the MediaRecorder surface the segmenter drives, so tests can fake it. */
export interface SegmentRecorderLike {
  state: string
  mimeType?: string
  ondataavailable: ((event: { data: Blob }) => void) | null
  onstop: (() => void) | null
  start(): void
  stop(): void
}

export interface SegmentedRecorderOptions {
  /** Builds a recorder on the shared mic stream. */
  createRecorder: () => SegmentRecorderLike
  /** Called with each finished segment, in order. */
  onSegment: (segment: RecordedSegment) => void
  segmentMs?: number
  now?: () => number
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (handle: unknown) => void
}

/**
 * Records one microphone stream as back-to-back self-contained segments:
 * a recorder runs for `segmentMs`, stops (emitting its file) and a fresh one
 * starts at once. `stop()` ends the current segment early and emits it.
 */
export class SegmentedRecorder {
  private recorder: SegmentRecorderLike | null = null
  private timer: unknown = null
  private running = false
  private readonly segmentMs: number
  private readonly now: () => number
  private readonly setTimer: (fn: () => void, ms: number) => unknown
  private readonly clearTimer: (handle: unknown) => void

  constructor(private readonly options: SegmentedRecorderOptions) {
    this.segmentMs = options.segmentMs ?? LIVE_SEGMENT_MS
    this.now = options.now ?? (() => Date.now())
    this.setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
    this.clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>))
  }

  get isRunning(): boolean {
    return this.running
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.next()
  }

  stop(): void {
    if (!this.running) return
    this.running = false
    if (this.timer !== null) this.clearTimer(this.timer)
    this.timer = null
    const recorder = this.recorder
    this.recorder = null
    if (recorder && recorder.state !== "inactive") recorder.stop()
  }

  private next(): void {
    if (!this.running) return
    const recorder = this.options.createRecorder()
    const chunks: Blob[] = []
    const startedAt = this.now()
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data)
    }
    recorder.onstop = () => {
      const durationMs = Math.max(0, this.now() - startedAt)
      if (chunks.length > 0) {
        const type = recorder.mimeType || chunks[0].type || "audio/webm"
        this.options.onSegment({ blob: new Blob(chunks, { type }), durationMs })
      }
    }
    this.recorder = recorder
    recorder.start()
    this.timer = this.setTimer(() => {
      this.timer = null
      const current = this.recorder
      // Start the next file first so the gap between segments is as short as possible.
      this.recorder = null
      this.next()
      if (current && current.state !== "inactive") current.stop()
    }, this.segmentMs)
  }
}

/** A recorded segment on its way to the server. */
export interface QueuedSegment extends RecordedSegment {
  speech: string
  /** Stays the same on every try, so the server stores the segment once. */
  id: string
}

/** The server answered an upload with something other than success. */
export class LiveUploadError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** The wait the server asked for (`Retry-After`), if any. */
    readonly retryAfterMs: number | null = null,
  ) {
    super(message)
    this.name = "LiveUploadError"
  }

  /** Whether the answer is final (signed out, not a debater, stream off) rather than a passing fault. */
  get refused(): boolean {
    return this.status >= 400 && this.status < 500 && ![408, 425, 429].includes(this.status)
  }
}

/** How long a segment is held for a server that is busy or unreachable. */
export const SEGMENT_KEEP_TRYING_MS = 2 * 60_000

/** Longest pause between two tries of one segment. */
const MAX_RETRY_DELAY_MS = 10_000

/** An upload that hasn't been answered after this long is tried again. */
const UPLOAD_TIMEOUT_MS = 30_000

/** How a broadcast's uploads are going. */
export interface SegmentUploadStatus {
  /** The segment being sent failed at least once and is being tried again. */
  retrying: boolean
  /** Audio given up on, in milliseconds: it is missing from the stream and its replay. */
  lostMs: number
}

export interface SegmentUploadQueueOptions {
  /** Called whenever the status changes. */
  onStatus?: (status: SegmentUploadStatus) => void
  keepTryingMs?: number
  now?: () => number
  wait?: (ms: number) => Promise<void>
}

/**
 * Uploads segments strictly one at a time, in the order they were recorded —
 * the server numbers them on arrival, so order on the wire is order on air.
 *
 * A failed upload is tried again, with growing pauses, until the segment is
 * {@link SEGMENT_KEEP_TRYING_MS} old; later segments wait behind it. The limit
 * is the segment's age rather than a number of tries, so a short outage loses
 * nothing and a long one never builds up more than that much audio. A segment
 * the server refuses outright ({@link LiveUploadError.refused}) is dropped at
 * once, since sending it again can't help.
 */
export class SegmentUploadQueue {
  private chain: Promise<void> = Promise.resolve()
  private failures = 0
  private status: SegmentUploadStatus = { retrying: false, lostMs: 0 }
  private readonly keepTryingMs: number
  private readonly now: () => number
  private readonly wait: (ms: number) => Promise<void>

  constructor(
    private readonly upload: (segment: QueuedSegment) => Promise<void>,
    private readonly options: SegmentUploadQueueOptions = {},
  ) {
    this.keepTryingMs = options.keepTryingMs ?? SEGMENT_KEEP_TRYING_MS
    this.now = options.now ?? (() => Date.now())
    this.wait = options.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  }

  /** Segments that were given up on. */
  get failed(): number {
    return this.failures
  }

  push(segment: RecordedSegment & { speech: string }): Promise<void> {
    const queued: QueuedSegment = { ...segment, id: crypto.randomUUID() }
    const giveUpAt = this.now() + this.keepTryingMs
    this.chain = this.chain.then(() => this.send(queued, giveUpAt))
    return this.chain
  }

  /** Resolves once everything queued so far has been sent (or given up on). */
  drain(): Promise<void> {
    return this.chain
  }

  private async send(segment: QueuedSegment, giveUpAt: number): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      try {
        await this.upload(segment)
        this.report({ retrying: false })
        return
      } catch (error) {
        const answer = error instanceof LiveUploadError ? error : null
        const delay = Math.min(Math.max(1000 * 2 ** attempt, answer?.retryAfterMs ?? 0), MAX_RETRY_DELAY_MS)
        if (answer?.refused || this.now() + delay > giveUpAt) {
          this.failures++
          this.report({ retrying: false, lostMs: this.status.lostMs + segment.durationMs })
          return
        }
        this.report({ retrying: true })
        await this.wait(delay)
      }
    }
  }

  private report(change: Partial<SegmentUploadStatus>): void {
    const next = { ...this.status, ...change }
    if (next.retrying === this.status.retrying && next.lostMs === this.status.lostMs) return
    this.status = next
    this.options.onStatus?.(next)
  }
}

/** Sends one segment to the stream. Throws {@link LiveUploadError} on a non-2xx answer. */
export async function uploadLiveSegment(
  id: string,
  segment: RecordedSegment & { speech: string; id?: string },
  endpoint = LIVE_ROUNDS_ENDPOINT,
  fetchImpl: typeof fetch = fetch,
): Promise<number> {
  const url =
    `${endpoint}?id=${encodeURIComponent(id)}&speech=${encodeURIComponent(segment.speech)}` +
    `&durationMs=${Math.round(segment.durationMs)}${segment.id ? `&segment=${encodeURIComponent(segment.id)}` : ""}`
  const res = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": (segment.blob.type || "audio/webm").split(";")[0] },
    body: segment.blob,
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  })
  const data = (await res.json().catch(() => ({}))) as { seq?: number; error?: string }
  if (!res.ok || typeof data.seq !== "number") {
    const retryAfter = Number(res.headers?.get("Retry-After") ?? NaN)
    throw new LiveUploadError(
      data.error ?? `Segment upload failed (${res.status}).`,
      res.status,
      Number.isFinite(retryAfter) ? retryAfter * 1000 : null,
    )
  }
  return data.seq
}

/**
 * Why a stream change wasn't confirmed: `signed-out` (401), `not-allowed`
 * (403, the stream belongs to other people), or `failed` (offline, busy, an
 * answer that was lost or unreadable), where asking again may work.
 */
export type LiveRegistrationFailure = "signed-out" | "not-allowed" | "failed"

export type LiveRegistrationOutcome = { ok: true; id: string } | { ok: false; reason: LiveRegistrationFailure }

/** Switches a round's stream on or off, or updates its details. Never throws. */
export async function sendLiveRegistration(
  registration: LiveRoundRegistration,
  endpoint = LIVE_ROUNDS_ENDPOINT,
  fetchImpl: typeof fetch = fetch,
): Promise<LiveRegistrationOutcome> {
  try {
    const res = await fetchImpl(endpoint, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(registration),
    })
    if (!res.ok) {
      return { ok: false, reason: res.status === 401 ? "signed-out" : res.status === 403 ? "not-allowed" : "failed" }
    }
    const data = (await res.json().catch(() => ({}))) as { id?: string }
    return isLiveStreamId(data.id) ? { ok: true, id: data.id } : { ok: false, reason: "failed" }
  } catch {
    return { ok: false, reason: "failed" }
  }
}

/** {@link sendLiveRegistration} for callers that only need the stream id: null when it wasn't confirmed. */
export async function registerLiveRound(
  registration: LiveRoundRegistration,
  endpoint = LIVE_ROUNDS_ENDPOINT,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const outcome = await sendLiveRegistration(registration, endpoint, fetchImpl)
  return outcome.ok ? outcome.id : null
}

/** Reads one stream (and its segments after `after`), or null when it can't be read. */
export async function fetchLiveRound(
  id: string,
  after = -1,
  endpoint = LIVE_ROUNDS_ENDPOINT,
  fetchImpl: typeof fetch = fetch,
): Promise<LiveRoundDetail | null> {
  try {
    const res = await fetchImpl(`${endpoint}?id=${encodeURIComponent(id)}&after=${after}`, { cache: "no-store" })
    if (!res.ok) return null
    return (await res.json()) as LiveRoundDetail
  } catch {
    return null
  }
}

/** Lists the public streams for the library: live ones first, then replays. */
export async function fetchLiveRounds(
  endpoint = LIVE_ROUNDS_ENDPOINT,
  fetchImpl: typeof fetch = fetch,
): Promise<LiveRoundSummary[]> {
  try {
    const res = await fetchImpl(endpoint, { cache: "no-store" })
    if (!res.ok) return []
    const data = (await res.json()) as { streams?: LiveRoundSummary[] }
    return Array.isArray(data.streams) ? data.streams : []
  } catch {
    return []
  }
}
