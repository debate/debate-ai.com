/**
 * Same-origin favicon proxy for docs tables (`img-src 'self'` CSP).
 *
 * See `lib/favicon/docs-favicon.ts`.
 */
import { faviconProxyResponse } from "@/lib/favicon/docs-favicon";

export async function GET(request: Request) {
  return faviconProxyResponse(request);
}

export async function HEAD(request: Request) {
  return faviconProxyResponse(request);
}
