/**
 * Amplitude events for library video playback.
 *
 * Fired for guests and signed-in users alike (identity is already cleared for
 * anonymous sessions — see {@link syncAmplitudeIdentity}). Call sites feed
 * progress through {@link reportVideoWatchProgress}; the helpers below decide
 * which events to send and keep the 5-minute milestone from double-counting.
 *
 * Hours are reported under two `audience_bucket` values so Amplitude charts can
 * sum **guest** hours and **all users** hours as separate series: a guest
 * watch increments both buckets; a signed-in watch increments only `all`.
 *
 * The DOM event name lives in `@debate-ai/videos` (`VIDEO_WATCH_PROGRESS_EVENT`)
 * so this module stays free of that package's import graph.
 */

/** Fired once per viewer+video when playback first becomes tracked. */
export const VIDEO_WATCHED_EVENT = "Video Watched"

/**
 * Fired once per viewer+video (and once per watch session) when furthest
 * playback position crosses five minutes.
 */
export const VIDEO_WATCHED_FIVE_MINUTES_EVENT = "Video Watched 5+ Minutes"

/** Incremental watch-time, chartable as summed `hours` by `audience_bucket`. */
export const VIDEO_HOURS_WATCHED_EVENT = "Video Hours Watched"

/** Furthest position (seconds) at which the 5-minute milestone fires. */
export const VIDEO_WATCH_FIVE_MINUTES_SECONDS = 5 * 60

/**
 * Position jumps larger than this are treated as seeks, not watched time, so a
 * scrub to the end of a round does not inflate hours.
 */
export const VIDEO_WATCH_HOURS_MAX_DELTA_SECONDS = 45

/** sessionStorage keys so a reload in the same tab does not re-fire uniques. */
const WATCHED_DEDUPE_KEY = "amplitudeVideoWatched"
const FIVE_MIN_DEDUPE_KEY = "amplitudeVideoWatchedFiveMin"

export type VideoWatchAudienceBucket = "guest" | "all"

/** The subset of `@amplitude/unified` these helpers call. */
export interface AmplitudeVideoWatchClient {
  track: (eventInput: string, eventProperties?: Record<string, unknown>) => unknown
  getUserId?: () => string | undefined
  getDeviceId?: () => string | undefined
  getSessionId?: () => number | undefined
}

export interface VideoWatchProgressDetail {
  videoId: string
  positionSeconds: number
  /** Furthest position recorded before this write; used for hour deltas. */
  previousPositionSeconds: number
  durationSeconds?: number
  title?: string
}

export interface ReportVideoWatchProgressOptions {
  /** True for signed-out visitors and anonymous better-auth guest sessions. */
  isGuest: boolean
  /**
   * Stable id for dedupe: signed-in `user.id`, else Amplitude device id, else
   * `"guest"`. Injected in tests.
   */
  viewerKey?: string
  /** Injectable clock for tests. */
  nowMs?: () => number
}

/** Last position we already attributed to hours, per video in this page life. */
const lastHoursPosition = new Map<string, number>()

/** In-memory dedupe — authoritative for this page; sessionStorage mirrors it. */
const watchedDedupe = new Set<string>()
const fiveMinDedupe = new Set<string>()
let dedupeHydrated = false

function hydrateDedupeFromSession(): void {
  if (dedupeHydrated) return
  dedupeHydrated = true
  if (typeof sessionStorage === "undefined") return
  for (const [storageKey, target] of [
    [WATCHED_DEDUPE_KEY, watchedDedupe],
    [FIVE_MIN_DEDUPE_KEY, fiveMinDedupe],
  ] as const) {
    try {
      const raw = sessionStorage.getItem(storageKey)
      const list = raw ? (JSON.parse(raw) as unknown) : []
      if (!Array.isArray(list)) continue
      for (const id of list) {
        if (typeof id === "string" && id.trim()) target.add(id)
      }
    } catch {
      // ignore corrupt storage
    }
  }
}

function persistDedupe(storageKey: string, ids: Set<string>): void {
  if (typeof sessionStorage === "undefined") return
  try {
    sessionStorage.setItem(storageKey, JSON.stringify([...ids]))
  } catch {
    // Quota / private mode — in-memory Set still covers this page life.
  }
}

function resolveViewerKey(
  client: AmplitudeVideoWatchClient,
  isGuest: boolean,
  explicit?: string,
): string {
  if (explicit && explicit.trim()) return explicit.trim()
  if (!isGuest) {
    const userId = client.getUserId?.()
    if (userId) return `user:${userId}`
  }
  const deviceId = client.getDeviceId?.()
  if (deviceId) return `device:${deviceId}`
  return "guest"
}

function dedupeKey(viewerKey: string, videoId: string, sessionId?: number): string {
  const sessionPart = sessionId != null ? String(sessionId) : "nosession"
  return `${viewerKey}|${sessionPart}|${videoId}`
}

function claimDedupe(kind: "watched" | "fiveMin", key: string): boolean {
  hydrateDedupeFromSession()
  const paid = kind === "watched" ? watchedDedupe : fiveMinDedupe
  const storageKey = kind === "watched" ? WATCHED_DEDUPE_KEY : FIVE_MIN_DEDUPE_KEY
  if (paid.has(key)) return false
  paid.add(key)
  persistDedupe(storageKey, paid)
  return true
}

function baseProps(
  detail: VideoWatchProgressDetail,
  isGuest: boolean,
): Record<string, unknown> {
  const props: Record<string, unknown> = {
    video_id: detail.videoId,
    is_guest: isGuest,
    position_seconds: detail.positionSeconds,
  }
  if (detail.title?.trim()) props.title = detail.title.trim()
  if (detail.durationSeconds != null && detail.durationSeconds > 0) {
    props.duration_seconds = detail.durationSeconds
  }
  return props
}

function trackHoursBuckets(
  client: AmplitudeVideoWatchClient,
  detail: VideoWatchProgressDetail,
  isGuest: boolean,
  watchedSeconds: number,
): void {
  if (!(watchedSeconds > 0)) return
  const hours = watchedSeconds / 3600
  const props = {
    ...baseProps(detail, isGuest),
    seconds: watchedSeconds,
    hours,
  }
  const buckets: VideoWatchAudienceBucket[] = isGuest ? ["guest", "all"] : ["all"]
  for (const audience_bucket of buckets) {
    client.track(VIDEO_HOURS_WATCHED_EVENT, { ...props, audience_bucket })
  }
}

/**
 * Sends Amplitude video-watch events for one progress update.
 *
 * - `Video Watched` once per viewer+video+session when tracking starts
 * - `Video Watched 5+ Minutes` once per viewer+video+session past five minutes
 * - `Video Hours Watched` for forward position deltas (seek jumps ignored),
 *   under `audience_bucket` `guest` and/or `all`
 *
 * @returns Which milestone / hours events were sent.
 */
export function reportVideoWatchProgress(
  client: AmplitudeVideoWatchClient,
  detail: VideoWatchProgressDetail,
  options: ReportVideoWatchProgressOptions,
): {
  watched: boolean
  fiveMinutes: boolean
  hoursEvents: number
  watchedSeconds: number
} {
  const videoId = detail.videoId?.trim()
  const empty = { watched: false, fiveMinutes: false, hoursEvents: 0, watchedSeconds: 0 }
  if (!videoId) return empty

  const isGuest = options.isGuest === true
  const viewerKey = resolveViewerKey(client, isGuest, options.viewerKey)
  const sessionId = client.getSessionId?.()
  const key = dedupeKey(viewerKey, videoId, sessionId)
  const props = baseProps({ ...detail, videoId }, isGuest)

  let watched = false
  if (claimDedupe("watched", key)) {
    client.track(VIDEO_WATCHED_EVENT, props)
    watched = true
  }

  let fiveMinutes = false
  if (
    detail.positionSeconds >= VIDEO_WATCH_FIVE_MINUTES_SECONDS &&
    claimDedupe("fiveMin", key)
  ) {
    client.track(VIDEO_WATCHED_FIVE_MINUTES_EVENT, props)
    fiveMinutes = true
  }

  const previous = Math.max(0, detail.previousPositionSeconds || 0)
  const baseline = lastHoursPosition.has(videoId)
    ? (lastHoursPosition.get(videoId) as number)
    : previous
  const rawDelta = Math.max(0, detail.positionSeconds - baseline)
  const watchedSeconds =
    rawDelta > 0 && rawDelta <= VIDEO_WATCH_HOURS_MAX_DELTA_SECONDS ? rawDelta : 0
  lastHoursPosition.set(videoId, Math.max(baseline, detail.positionSeconds))

  let hoursEvents = 0
  if (watchedSeconds > 0) {
    trackHoursBuckets(client, { ...detail, videoId }, isGuest, watchedSeconds)
    hoursEvents = isGuest ? 2 : 1
  }

  return { watched, fiveMinutes, hoursEvents, watchedSeconds }
}

/** Test helper: clears in-memory hour baselines and session dedupe keys. */
export function resetVideoWatchAnalyticsState(): void {
  lastHoursPosition.clear()
  watchedDedupe.clear()
  fiveMinDedupe.clear()
  dedupeHydrated = false
  if (typeof sessionStorage === "undefined") return
  try {
    sessionStorage.removeItem(WATCHED_DEDUPE_KEY)
    sessionStorage.removeItem(FIVE_MIN_DEDUPE_KEY)
  } catch {
    // ignore
  }
}
