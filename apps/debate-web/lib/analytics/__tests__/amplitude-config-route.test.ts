/**
 * @fileoverview `/api/amplitude/config` returns the browser project API key
 * from Worker env when the client bundle was built without it. Never returns
 * the Dashboard secret.
 */

import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

const env: Record<string, string | undefined> = {}

vi.mock("@/lib/env", () => ({ getEnv: (key: string) => env[key] }))
vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => ({}),
  getCorpusDBFromContext: async () => ({}),
  getCloudflareContext: () => undefined,
}))

const route = await import("@/app/api/amplitude/config/route")

const KEY = "cd6b0d8a000fdbc113d2b426e84f0a32"

beforeEach(() => {
  for (const key of Object.keys(env)) delete env[key]
})

describe("GET /api/amplitude/config", () => {
  it("returns the resolved browser API key", async () => {
    env.NEXT_PUBLIC_AMPLITUDE_API_KEY = KEY
    env.AMPLITUDE_SECRET = "b228634f40f4ecd104958b037dfefdb9"
    const res = await route.GET()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ apiKey: KEY })
    const body = JSON.stringify(await (await route.GET()).json())
    expect(body).not.toContain("b228634f")
  })

  it("returns null when no well-formed key is configured", async () => {
    const res = await route.GET()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ apiKey: null })
  })
})
