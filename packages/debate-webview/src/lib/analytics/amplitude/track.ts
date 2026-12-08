/**
 * @fileoverview Thin Amplitude track registry used by product surfaces that
 * live in `@debate-ai/webview` (which does not depend on `@amplitude/unified`).
 *
 * `apps/debate-web/app/amplitude.tsx` registers the real SDK after `initAll`.
 * Until then — and when no API key is configured — {@link trackAmplitudeEvent}
 * is a no-op so click handlers stay safe in tests and offline builds.
 *
 * @module analytics/amplitude/track
 */

/** Event properties Amplitude accepts from our helpers. */
export type AmplitudeEventProps = Record<string, string | number | boolean | null | undefined>

/** The subset of `@amplitude/unified` the track helper needs. */
export interface AmplitudeTrackClient {
  track: (eventInput: string, eventProperties?: AmplitudeEventProps) => unknown
}

let client: AmplitudeTrackClient | null = null

/** Registers (or clears) the SDK instance that should receive product events. */
export function setAmplitudeTrackClient(next: AmplitudeTrackClient | null): void {
  client = next
}

/** Test-only: who is currently registered. */
export function getAmplitudeTrackClient(): AmplitudeTrackClient | null {
  return client
}

/**
 * Sends one event through the registered Amplitude client. A no-op when the
 * SDK has not initialised yet (missing key, still loading, or tests).
 */
export function trackAmplitudeEvent(eventName: string, props?: AmplitudeEventProps): void {
  if (!client) return
  try {
    client.track(eventName, props)
  } catch (error) {
    console.error("[amplitude] track failed", error)
  }
}
