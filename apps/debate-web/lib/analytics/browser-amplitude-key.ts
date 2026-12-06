/**
 * @fileoverview Resolves the Amplitude **project API key** the browser SDK
 * should start with. Prefers `NEXT_PUBLIC_AMPLITUDE_API_KEY` (intended for the
 * client), then `AMPLITUDE_API_KEY` (Dashboard REST key — same project API key
 * on the debate Amplitude project). The secret key is never considered.
 *
 * Build-time inlining of `NEXT_PUBLIC_*` only happens when the deploy build
 * env has the variable. Cloudflare Workers Builds / dashboard Variables land
 * on the Worker at runtime, so `/api/amplitude/config` exposes this resolved
 * key to the client when the bundle was built without it.
 */
import { resolveAmplitudeKey } from "@debate-ai/webview/lib/analytics/amplitude/key"
import { getEnv } from "../env"

/** Well-formed Amplitude project API key from Worker / process env, or null. */
export function resolveBrowserAmplitudeApiKey(): string | null {
  return (
    resolveAmplitudeKey(getEnv("NEXT_PUBLIC_AMPLITUDE_API_KEY")) ??
    resolveAmplitudeKey(getEnv("AMPLITUDE_API_KEY"))
  )
}
