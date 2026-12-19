/**
 * @fileoverview Same-origin QwkSearch API proxy: path mapping, header
 * forwarding, and refusal of traversal / wrong prefixes.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  QWKSEARCH_API_PROXY_BASE,
  QWKSEARCH_API_PROXY_PREFIX,
  proxyQwkSearchApi,
  qwksearchApiUpstreamUrl,
} from "../api-proxy"

const ORIGIN = "https://d.ebate.app"
const UPSTREAM = "https://qwksearch.com"

function proxyRequest(path: string, init?: RequestInit) {
  return new Request(`${ORIGIN}${QWKSEARCH_API_PROXY_PREFIX}/api/${path}`, init)
}

describe("qwksearchApiUpstreamUrl", () => {
  it("maps Research Agents paths onto qwksearch.com /api", () => {
    expect(qwksearchApiUpstreamUrl(`${ORIGIN}/api/qwksearch/api/agent/providers`, UPSTREAM)?.href).toBe(
      `${UPSTREAM}/api/agent/providers`,
    )
    expect(qwksearchApiUpstreamUrl(`${ORIGIN}/api/qwksearch/api/agent/chats?chat=1`, UPSTREAM)?.href).toBe(
      `${UPSTREAM}/api/agent/chats?chat=1`,
    )
    expect(
      qwksearchApiUpstreamUrl(`${ORIGIN}/api/qwksearch/api/doc/google-docs/auth/status`, UPSTREAM)?.href,
    ).toBe(`${UPSTREAM}/api/doc/google-docs/auth/status`)
  })

  it("exposes the browser base the embed points grab-url at", () => {
    expect(QWKSEARCH_API_PROXY_BASE).toBe("/api/qwksearch/api/")
  })

  it("rejects traversal, empty segments, and non-proxy paths", () => {
    expect(qwksearchApiUpstreamUrl(`${ORIGIN}/api/qwksearch/api/../secret`, UPSTREAM)).toBeNull()
    expect(qwksearchApiUpstreamUrl(`${ORIGIN}/api/qwksearch/api//agent`, UPSTREAM)).toBeNull()
    expect(qwksearchApiUpstreamUrl(`${ORIGIN}/api/qwksearch/session`, UPSTREAM)).toBeNull()
    expect(qwksearchApiUpstreamUrl(`${ORIGIN}/api/other/api/agent`, UPSTREAM)).toBeNull()
  })
})

describe("proxyQwkSearchApi", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("answers OPTIONS locally without calling upstream", async () => {
    const fetchImpl = vi.fn()
    const res = await proxyQwkSearchApi(proxyRequest("agent/providers", { method: "OPTIONS" }), fetchImpl, UPSTREAM)
    expect(res.status).toBe(204)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("forwards method, body, and API key; strips upstream CORS headers", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          "content-type": "application/json",
          "access-control-allow-origin": "https://evil.example",
          "x-upstream": "1",
        },
      }),
    )

    const res = await proxyQwkSearchApi(
      proxyRequest("agent/chats", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": "qwk_test" },
        body: JSON.stringify({ q: "1" }),
      }),
      fetchImpl,
      UPSTREAM,
    )

    expect(fetchImpl).toHaveBeenCalledOnce()
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string | URL, RequestInit]
    expect(String(url)).toBe(`${UPSTREAM}/api/agent/chats`)
    expect(init.method).toBe("POST")
    expect(new Headers(init.headers).get("x-api-key")).toBe("qwk_test")
    expect(new TextDecoder().decode(init.body as ArrayBuffer)).toBe(JSON.stringify({ q: "1" }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(res.headers.get("content-type")).toMatch(/application\/json/)
    expect(res.headers.get("access-control-allow-origin")).toBeNull()
    expect(res.headers.get("x-upstream")).toBe("1")
  })

  it("answers 404 for a path outside the proxy and 502 when upstream fails", async () => {
    const missing = await proxyQwkSearchApi(
      new Request(`${ORIGIN}/api/qwksearch/session`),
      vi.fn(),
      UPSTREAM,
    )
    expect(missing.status).toBe(404)

    const fetchImpl = vi.fn(async () => {
      throw new TypeError("network")
    })
    const failed = await proxyQwkSearchApi(proxyRequest("agent/providers"), fetchImpl, UPSTREAM)
    expect(failed.status).toBe(502)
    expect(await failed.json()).toMatchObject({ error: "upstream_unreachable" })
  })
})
