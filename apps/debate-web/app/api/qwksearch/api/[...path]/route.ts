/**
 * @fileoverview Same-origin pass-through to `https://qwksearch.com/api/…`.
 *
 * Research Agents (and the rest of the embedded qwksearch UI) call
 * `/api/qwksearch/api/…` so the browser never needs a CORS allowlist on
 * qwksearch.com for Debate AI hosts such as `d.ebate.app`. See
 * `lib/qwksearch/api-proxy.ts`.
 */
import { proxyQwkSearchApi } from "@/lib/qwksearch/api-proxy"

export const GET = (request: Request) => proxyQwkSearchApi(request)
export const HEAD = (request: Request) => proxyQwkSearchApi(request)
export const POST = (request: Request) => proxyQwkSearchApi(request)
export const PUT = (request: Request) => proxyQwkSearchApi(request)
export const PATCH = (request: Request) => proxyQwkSearchApi(request)
export const DELETE = (request: Request) => proxyQwkSearchApi(request)
export const OPTIONS = (request: Request) => proxyQwkSearchApi(request)
