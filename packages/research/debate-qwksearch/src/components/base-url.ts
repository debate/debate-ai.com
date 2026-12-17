/**
 * @fileoverview Points the embedded qwksearch UI's API clients at this app's
 * same-origin QwkSearch proxy before any of them are evaluated.
 *
 * `qwksearch-api-client` (bundled inside `research-agent-ui`) captures its
 * base URL ONCE at module-evaluation time: `window.NEXT_PUBLIC_BASE_URL`
 * falling back to `window.location.origin`. Calling qwksearch.com directly
 * from `d.ebate.app` / `debate-ai.com` needs a CORS allowlist on that host;
 * when the allowlist (or a Cloudflare preflight) fails, Research Agents
 * cannot load chat history or providers.
 *
 * The proxy at `/api/qwksearch/api/…` (see the web app's
 * `lib/qwksearch/api-proxy.ts`) forwards to qwksearch.com server-side, so the
 * browser stays same-origin. `qwksearch-api-client` appends `/api` itself;
 * grab-url wants the `/api/` suffix spelled out.
 *
 * A `<head>` script can only cover full page loads; when the user reaches
 * /doc via client-side navigation the route's chunk (and with it the
 * api-client module) is evaluated long after any head script ran. Importing
 * this module FIRST in every qwksearch-UI entry file guarantees the global
 * is set before the api-client module evaluates, in both load paths — ES
 * module evaluation order runs this file to completion before
 * `research-agent-ui` (and its bundled api-client) is touched.
 *
 * The global is only read at that one capture point, so leaving it set for
 * the rest of the session is harmless to every other debate-ai page.
 */

/** Public QwkSearch site (connect consent, settings links). Not the API base. */
export const QWKSEARCH_ORIGIN = "https://qwksearch.com"

/**
 * Same-origin prefix the api-client treats as the QwkSearch deployment root.
 * It appends `/api` → `/api/qwksearch/api/…`, which the web app proxies.
 */
export const QWKSEARCH_API_PROXY_PREFIX = "/api/qwksearch"

/** `qwksearch-api-client` appends `/api` itself; grab-url wants it spelled out. */
export const QWKSEARCH_API_BASE = `${QWKSEARCH_API_PROXY_PREFIX}/api/`

declare global {
  interface Window {
    NEXT_PUBLIC_BASE_URL?: string
  }
}

if (typeof window !== "undefined") {
  window.NEXT_PUBLIC_BASE_URL = `${window.location.origin}${QWKSEARCH_API_PROXY_PREFIX}`
}
