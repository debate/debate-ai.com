import { NextResponse } from "next/server"
import { resolveBrowserAmplitudeApiKey } from "@/lib/analytics/browser-amplitude-key"

/**
 * Public Amplitude browser config. Returns only the ingestion-scoped project
 * API key (never the secret). Used when the client bundle was built without
 * `NEXT_PUBLIC_AMPLITUDE_API_KEY` inlined — the Worker still has the key as a
 * Variable / secret at runtime.
 */
export async function GET() {
  const apiKey = resolveBrowserAmplitudeApiKey()
  return NextResponse.json(
    { apiKey },
    {
      headers: {
        // Short cache: key rotates rarely, but avoid pinning a revoked key.
        "Cache-Control": "public, max-age=300",
      },
    },
  )
}
