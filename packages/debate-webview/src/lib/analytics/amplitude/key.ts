/**
 * Which Amplitude key the browser starts with, if any.
 *
 * The key comes only from `NEXT_PUBLIC_AMPLITUDE_API_KEY`, inlined at build
 * time; the GitHub deploy workflow passes the repo variable of the same name.
 * There is no fallback key in the code: a key baked into the bundle outlives
 * the project it belongs to, and Amplitude then answers every batch and the
 * Session Replay config request with "Invalid API key" errors. Without a
 * well-formed key the SDK is never started, so nothing touches the network.
 */
const AMPLITUDE_API_KEY_PATTERN = /^[0-9a-f]{32}$/i

export function resolveAmplitudeKey(buildKey: string | undefined): string | null {
  const key = buildKey?.trim() ?? ""
  return AMPLITUDE_API_KEY_PATTERN.test(key) ? key : null
}
