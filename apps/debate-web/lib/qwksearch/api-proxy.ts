/**
 * @fileoverview Same-origin proxy from Debate AI onto qwksearch.com's `/api/*`.
 *
 * The embedded Research Agents UI used to call `https://qwksearch.com/api/…`
 * straight from the browser. That needs a CORS allowlist on qwksearch that
 * includes every Debate AI host (`debate-ai.com`, `d.ebate.app`, …). When the
 * allowlist lags a new host — or Cloudflare challenges a cross-origin
 * preflight — chat history and providers fail with a CORS error.
 *
 * Pointing the embed at `/api/qwksearch/api/…` keeps the browser same-origin;
 * this module forwards to qwksearch.com and streams the body back. Only paths
 * under `/api/` on the configured QwkSearch origin are reachable.
 */

import { DEFAULT_QWKSEARCH_ORIGIN, qwksearchOrigin } from "@debate-ai/qwksearch/lib/connect"

/** Browser path prefix; the client appends `/api/…` under it. */
export const QWKSEARCH_API_PROXY_PREFIX = "/api/qwksearch"

/** Full same-origin base grab-url / the api-client talk to (`…/api/`). */
export const QWKSEARCH_API_PROXY_BASE = `${QWKSEARCH_API_PROXY_PREFIX}/api/`

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
])

/** Request headers safe to forward to QwkSearch. */
const FORWARD_REQUEST_HEADERS = [
  "accept",
  "accept-language",
  "content-type",
  "authorization",
  "x-api-key",
  "x-requested-with",
]

/**
 * Maps a proxy request URL onto the upstream QwkSearch `/api/…` URL, or
 * `null` when the path is not forwardable (traversal, empty, wrong prefix).
 */
export function qwksearchApiUpstreamUrl(
  requestUrl: string,
  upstreamOrigin: string = qwksearchOrigin(process.env.QWKSEARCH_ORIGIN),
  proxyBase: string = QWKSEARCH_API_PROXY_PREFIX,
): URL | null {
  let url: URL
  try {
    url = new URL(requestUrl)
  } catch {
    return null
  }
  const prefix = `${proxyBase}/api/`
  if (!url.pathname.startsWith(prefix)) return null
  const rest = url.pathname.slice(prefix.length)
  if (!rest || rest.split("/").some((s) => s === "" || s === "." || s === "..")) return null
  try {
    if (rest !== decodeURIComponent(rest) && decodeURIComponent(rest).includes("/../")) return null
  } catch {
    return null
  }

  const origin = upstreamOrigin.replace(/\/+$/, "") || DEFAULT_QWKSEARCH_ORIGIN
  const upstream = new URL(`${origin}/api/${rest}`)
  if (upstream.origin !== new URL(origin).origin) return null
  if (!upstream.pathname.startsWith("/api/")) return null
  upstream.search = url.search
  return upstream
}

function copyRequestHeaders(from: Headers): Headers {
  const headers = new Headers()
  for (const name of FORWARD_REQUEST_HEADERS) {
    const value = from.get(name)
    if (value) headers.set(name, value)
  }
  return headers
}

function copyResponseHeaders(from: Headers): Headers {
  const headers = new Headers()
  from.forEach((value, key) => {
    if (HOP_BY_HOP.has(key.toLowerCase())) return
    // Never leak upstream CORS onto the same-origin response.
    if (key.toLowerCase().startsWith("access-control-")) return
    headers.append(key, value)
  })
  return headers
}

/**
 * Forwards the request to QwkSearch and streams the response. Answers 404
 * when the path is not under the proxy prefix; 502 when upstream is unreachable.
 */
export async function proxyQwkSearchApi(
  request: Request,
  fetchImpl: typeof fetch = fetch,
  upstreamOrigin: string = qwksearchOrigin(process.env.QWKSEARCH_ORIGIN),
): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        Allow: "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Max-Age": "86400",
      },
    })
  }

  const upstreamUrl = qwksearchApiUpstreamUrl(request.url, upstreamOrigin)
  if (!upstreamUrl) {
    return Response.json({ error: "not_found", message: "Unknown QwkSearch API path." }, { status: 404 })
  }

  const init: RequestInit = {
    method: request.method,
    headers: copyRequestHeaders(request.headers),
    redirect: "manual",
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    // Buffer rather than stream: half-duplex streaming is not available on
    // every Workers deploy target (same constraint as /api/doc/uploads).
    init.body = await request.arrayBuffer()
  }

  let upstream: Response
  try {
    upstream = await fetchImpl(upstreamUrl, init)
  } catch {
    return Response.json(
      { error: "upstream_unreachable", message: "QwkSearch could not be reached." },
      { status: 502 },
    )
  }

  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: copyResponseHeaders(upstream.headers),
  })
}
