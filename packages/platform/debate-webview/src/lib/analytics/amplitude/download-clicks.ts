/**
 * @fileoverview Homepage / Features page download-button analytics.
 *
 * The six store cells (Chrome extension, Windows, macOS, Linux, iOS, Android)
 * POST to `/api/downloads/click` on click. The Worker hashes the visitor IP and
 * inserts at most one row per `(ip, target)`, so the Amplitude "Download Clicked"
 * event counts unique visitors only — the same IP clicking again does not
 * inflate it. Counters are not shown under the badges.
 *
 * @module analytics/amplitude/download-clicks
 */

import { trackAmplitudeEvent } from "./track"

/** The six download cells on the Features / homepage hero. */
export const DOWNLOAD_TARGETS = [
  "chrome-extension",
  "windows",
  "macos",
  "linux",
  "ios",
  "android",
] as const

export type DownloadTarget = (typeof DOWNLOAD_TARGETS)[number]

/** Amplitude event fired once per unique IP per download target. */
export const DOWNLOAD_CLICKED_EVENT = "Download Clicked"

/** Empty counters for every known target. */
export function emptyDownloadCounts(): Record<DownloadTarget, number> {
  return {
    "chrome-extension": 0,
    windows: 0,
    macos: 0,
    linux: 0,
    ios: 0,
    android: 0,
  }
}

/** True when `value` is one of the six instrumented download targets. */
export function isDownloadTarget(value: unknown): value is DownloadTarget {
  return typeof value === "string" && (DOWNLOAD_TARGETS as readonly string[]).includes(value)
}

/** Normalises a partial counts map into a full per-target record. */
export function normalizeDownloadCounts(
  input: Partial<Record<string, number>> | null | undefined,
): Record<DownloadTarget, number> {
  const counts = emptyDownloadCounts()
  if (!input) return counts
  for (const target of DOWNLOAD_TARGETS) {
    const value = input[target]
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      counts[target] = Math.floor(value)
    }
  }
  return counts
}

export interface DownloadClickResponse {
  ok: true
  inserted: boolean
  counts: Record<DownloadTarget, number>
  /** Sum of unique-IP rows across every target. */
  total: number
  skipped?: "no-ip"
}

/**
 * Loads the current unique-IP download counters for the six store buttons.
 * Returns zeros when the request fails so the UI can still render.
 */
export async function fetchDownloadCounts(
  signal?: AbortSignal,
): Promise<Record<DownloadTarget, number>> {
  try {
    const response = await fetch("/api/downloads/click", {
      credentials: "same-origin",
      signal,
    })
    if (!response.ok) return emptyDownloadCounts()
    const body = (await response.json()) as { counts?: Partial<Record<string, number>> }
    return normalizeDownloadCounts(body.counts)
  } catch {
    return emptyDownloadCounts()
  }
}

/**
 * Records a download-button click: dedupes by visitor IP on the server, then
 * fires Amplitude only when this IP had not been counted for that target yet.
 */
export async function recordDownloadClick(target: DownloadTarget): Promise<DownloadClickResponse> {
  const fallback: DownloadClickResponse = {
    ok: true,
    inserted: false,
    counts: emptyDownloadCounts(),
    total: 0,
  }
  try {
    const response = await fetch("/api/downloads/click", {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ target }),
    })
    if (!response.ok) return fallback
    const body = (await response.json()) as Partial<DownloadClickResponse> & {
      counts?: Partial<Record<string, number>>
    }
    const counts = normalizeDownloadCounts(body.counts)
    const inserted = body.inserted === true
    const total =
      typeof body.total === "number" && Number.isFinite(body.total)
        ? Math.floor(body.total)
        : DOWNLOAD_TARGETS.reduce((sum, key) => sum + counts[key], 0)

    if (inserted) {
      trackAmplitudeEvent(DOWNLOAD_CLICKED_EVENT, {
        download_target: target,
        is_unique_ip: true,
      })
    }

    return {
      ok: true,
      inserted,
      counts,
      total,
      skipped: body.skipped === "no-ip" ? "no-ip" : undefined,
    }
  } catch {
    return fallback
  }
}
