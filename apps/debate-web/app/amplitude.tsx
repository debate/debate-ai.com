"use client"

import { useEffect, useState } from "react"
import * as amplitude from "@amplitude/unified"
import { useSession } from "@debate-ai/webview/lib/hooks/useSession"
import { syncAmplitudeIdentity } from "@debate-ai/webview/lib/analytics/amplitude/identity"
import { SESSION_REPLAY_OPTIONS } from "@debate-ai/webview/lib/analytics/amplitude/replay-config"
import { resolveAmplitudeKey } from "@debate-ai/webview/lib/analytics/amplitude/key"
import { setAmplitudeTrackClient } from "@debate-ai/webview/lib/analytics/amplitude/track"
import {
  reportVideoWatchProgress,
  type VideoWatchProgressDetail,
} from "@debate-ai/webview/lib/analytics/amplitude/video-watch"
import { reportGuestVideoWatch } from "@debate-ai/webview/lib/videos/guest-watch-beacon"
import { VIDEO_WATCH_PROGRESS_EVENT } from "@debate-ai/videos"

/**
 * Amplitude starts once, in the browser, before anything else can emit an
 * event. Prefer `NEXT_PUBLIC_AMPLITUDE_API_KEY` inlined at build time; when
 * that is missing (Cloudflare Workers Builds / a deploy without the GitHub
 * repo variable), fetch `/api/amplitude/config` so the Worker’s runtime
 * `NEXT_PUBLIC_AMPLITUDE_API_KEY` or `AMPLITUDE_API_KEY` still starts the SDK.
 *
 * The Analytics project API key is public and ingestion-scoped — it may ship
 * in the client by design. Without a well-formed key `initAll` is skipped so
 * a missing config does not look like an SDK bug.
 *
 * Once initialised, the signed-in user's database id is set as Amplitude's
 * user id (see @debate-ai/webview/lib/analytics/amplitude/identity.ts) so their
 * events and Session Replay recordings are attributed to them. Library video
 * progress (guests and signed-in) is reported via
 * `@debate-ai/webview/lib/analytics/amplitude/video-watch`.
 */
async function loadAmplitudeApiKey(): Promise<{ key: string | null; source: "build" | "runtime" | "missing"; rawBuild?: string }> {
  const buildKey = process.env.NEXT_PUBLIC_AMPLITUDE_API_KEY
  const fromBuild = resolveAmplitudeKey(buildKey)
  if (fromBuild) return { key: fromBuild, source: "build" }

  try {
    const response = await fetch("/api/amplitude/config", { credentials: "same-origin" })
    if (response.ok) {
      const body = (await response.json()) as { apiKey?: unknown }
      const fromRuntime = resolveAmplitudeKey(typeof body.apiKey === "string" ? body.apiKey : undefined)
      if (fromRuntime) return { key: fromRuntime, source: "runtime" }
    }
  } catch (error) {
    console.error("[amplitude] could not load runtime API key", error)
  }

  return { key: null, source: "missing", rawBuild: buildKey }
}

export function Amplitude() {
  const [ready, setReady] = useState(false)
  const { user, isLoading } = useSession()

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const { key, source, rawBuild } = await loadAmplitudeApiKey()
      if (cancelled) return
      if (!key) {
        if (rawBuild?.trim()) {
          console.warn("[amplitude] NEXT_PUBLIC_AMPLITUDE_API_KEY is not a 32-character project API key — analytics disabled")
        } else if (process.env.NODE_ENV !== "production") {
          console.info("[amplitude] Amplitude API key is not set (build or /api/amplitude/config) — no events will be sent")
        }
        return
      }
      if (source === "runtime" && process.env.NODE_ENV !== "production") {
        console.info("[amplitude] using runtime API key from /api/amplitude/config")
      }
      try {
        await amplitude.initAll(key, {
          serverZone: "US",
          analytics: { autocapture: true },
          // The card editor is blocked from replay; see @debate-ai/webview/lib/analytics/amplitude/replay-config.ts.
          sessionReplay: SESSION_REPLAY_OPTIONS,
        })
        if (cancelled) return
        // Product surfaces in `@debate-ai/webview` call trackAmplitudeEvent; they
        // do not import the SDK, so register it here once init succeeds.
        setAmplitudeTrackClient(amplitude)
        setReady(true)
      } catch (error) {
        console.error("[amplitude] init failed", error)
      }
    })()
    return () => {
      cancelled = true
      setAmplitudeTrackClient(null)
    }
  }, [])

  const userId = user?.id
  const isAnonymous = (user as { isAnonymous?: boolean | null } | null)?.isAnonymous ?? false

  useEffect(() => {
    // Wait for both: before init, getUserId() can't see the id Amplitude
    // persisted last visit; while the session is loading, a signed-in user
    // would briefly look signed out and be reset.
    if (!ready || isLoading) return
    try {
      syncAmplitudeIdentity(amplitude, userId ? { id: userId, isAnonymous } : null)
    } catch (error) {
      console.error("[amplitude] could not set user identity", error)
    }
  }, [ready, isLoading, userId, isAnonymous])

  // Guests and signed-in users: watch-history writes emit this event from
  // `@debate-ai/videos`; we turn them into Amplitude milestones + hour buckets.
  // Guests also beacon watch-time deltas to `/api/videos/watch-beacon` so Admin
  // → Users can show hours watched (opens alone are not enough).
  useEffect(() => {
    if (!ready || isLoading) return
    const isGuest = !userId || isAnonymous
    const onProgress = (event: Event) => {
      const detail = (event as CustomEvent<VideoWatchProgressDetail>).detail
      if (!detail?.videoId) return
      try {
        const result = reportVideoWatchProgress(amplitude, detail, {
          isGuest,
          viewerKey: userId && !isAnonymous ? `user:${userId}` : undefined,
        })
        if (isGuest && result.watchedSeconds > 0) {
          reportGuestVideoWatch(detail.videoId, result.watchedSeconds)
        }
      } catch (error) {
        console.error("[amplitude] video watch progress failed", error)
      }
    }
    window.addEventListener(VIDEO_WATCH_PROGRESS_EVENT, onProgress)
    return () => window.removeEventListener(VIDEO_WATCH_PROGRESS_EVENT, onProgress)
  }, [ready, isLoading, userId, isAnonymous])

  return null
}
