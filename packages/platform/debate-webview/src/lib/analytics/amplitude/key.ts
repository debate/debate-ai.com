/**
 * Which Amplitude key the browser starts with, if any.
 *
 * Prefer `NEXT_PUBLIC_AMPLITUDE_API_KEY` inlined at build time (GitHub Actions
 * passes the repo variable). When the bundle was built without it, the client
 * loads the same project API key at runtime from `/api/amplitude/config`
 * (Worker `NEXT_PUBLIC_AMPLITUDE_API_KEY` or `AMPLITUDE_API_KEY`). Only a
 * well-formed 32-character hex project API key is accepted — a rotated or
 * placeholder value must not start the SDK.
 */
const AMPLITUDE_API_KEY_PATTERN = /^[0-9a-f]{32}$/i

export function resolveAmplitudeKey(buildKey: string | undefined): string | null {
  const key = buildKey?.trim() ?? ""
  return AMPLITUDE_API_KEY_PATTERN.test(key) ? key : null
}
