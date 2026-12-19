/**
 * @fileoverview Edge cases of the Moonshine model cache: browsers without
 * Cache Storage, partial or length-less cache entries, download progress
 * against unknown sizes, and how the cached `fetch` treats other request
 * shapes, failures and a fetch replaced mid-load.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  MOONSHINE_DOWNLOAD_BYTES,
  MOONSHINE_MODEL_FILES,
  downloadMoonshineModel,
  moonshineModelStatus,
  removeMoonshineModel,
  withMoonshineCache,
} from "../src/recorder/moonshine-model-cache"

function fakeCaches(options: { failOpen?: boolean } = {}) {
  const stores = new Map<string, Map<string, Response>>()
  const open = async (name: string) => {
    if (options.failOpen) throw new Error("storage unavailable")
    if (!stores.has(name)) stores.set(name, new Map())
    const store = stores.get(name)!
    return {
      match: async (url: string) => store.get(url)?.clone(),
      put: async (url: string, res: Response) => {
        store.set(url, new Response(await res.arrayBuffer(), { headers: res.headers }))
      },
      delete: async (url: string) => store.delete(url),
    }
  }
  return { stores, api: { has: async (name: string) => stores.has(name), open } }
}

const [ENCODER, DECODER] = MOONSHINE_MODEL_FILES
const withLength = (text: string) => new Response(text, { headers: { "content-length": String(text.length) } })

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("without Cache Storage", () => {
  beforeEach(() => {
    vi.stubGlobal("caches", undefined)
  })

  it("reports nothing downloaded and removes nothing", async () => {
    expect(await moonshineModelStatus()).toEqual({ downloaded: false, bytes: 0 })
    await expect(removeMoonshineModel()).resolves.toBeUndefined()
  })

  it("can't download", async () => {
    await expect(downloadMoonshineModel()).rejects.toThrow("no Cache Storage")
  })

  it("just runs the loader and leaves fetch alone", async () => {
    const network = vi.fn()
    vi.stubGlobal("fetch", network)
    expect(await withMoonshineCache(async () => "loaded")).toBe("loaded")
    expect(globalThis.fetch).toBe(network)
  })
})

describe("model status", () => {
  let fake: ReturnType<typeof fakeCaches>
  beforeEach(() => {
    fake = fakeCaches()
    vi.stubGlobal("caches", fake.api)
  })

  it("counts a file's bytes from its body when it carries no length, and is incomplete with one file", async () => {
    const cache = await fake.api.open("debate-ai-models")
    await cache.put(ENCODER, new Response("12345"))
    expect(await moonshineModelStatus()).toEqual({ downloaded: false, bytes: 5 })
  })

  it("treats a zero or garbage length as unknown", async () => {
    const cache = await fake.api.open("debate-ai-models")
    await cache.put(ENCODER, new Response("abc", { headers: { "content-length": "0" } }))
    await cache.put(DECODER, new Response("abcd", { headers: { "content-length": "nope" } }))
    expect(await moonshineModelStatus()).toEqual({ downloaded: true, bytes: 7 })
  })

  it("removes nothing when nothing was downloaded, and removes both files when it was", async () => {
    await expect(removeMoonshineModel()).resolves.toBeUndefined()
    const cache = await fake.api.open("debate-ai-models")
    await cache.put(ENCODER, withLength("a"))
    await cache.put(DECODER, withLength("b"))
    await removeMoonshineModel()
    expect(fake.stores.get("debate-ai-models")!.size).toBe(0)
  })
})

describe("downloadMoonshineModel progress", () => {
  beforeEach(() => {
    vi.stubGlobal("caches", fakeCaches().api)
  })

  it("scales progress to the files' reported sizes and finishes at 1", async () => {
    const fetchImpl = vi.fn(async () => withLength("x".repeat(40)))
    const progress: number[] = []
    await downloadMoonshineModel((f) => progress.push(f), fetchImpl as unknown as typeof fetch)
    expect(progress.every((f) => f >= 0 && f <= 1)).toBe(true)
    expect(progress.at(-1)).toBe(1)
    expect(Math.max(...progress.slice(0, -1))).toBeGreaterThan(0)
  })

  it("falls back to the expected total when files report no length, never exceeding 1", async () => {
    const fetchImpl = vi.fn(async () => new Response("y".repeat(10)))
    const progress: number[] = []
    await downloadMoonshineModel((f) => progress.push(f), fetchImpl as unknown as typeof fetch)
    expect(progress[0]).toBeCloseTo(10 / MOONSHINE_DOWNLOAD_BYTES, 10)
    expect(progress.at(-1)).toBe(1)
  })

  it("downloads only the file that isn't cached yet", async () => {
    const fake = fakeCaches()
    vi.stubGlobal("caches", fake.api)
    await (await fake.api.open("debate-ai-models")).put(ENCODER, withLength("cached"))
    const fetchImpl = vi.fn(async () => withLength("fresh"))
    await downloadMoonshineModel(undefined, fetchImpl as unknown as typeof fetch)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(fetchImpl).toHaveBeenCalledWith(DECODER)
  })

  it("rejects a response without a body", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }))
    await expect(downloadMoonshineModel(undefined, fetchImpl as unknown as typeof fetch)).rejects.toThrow(
      "Moonshine download failed (200)",
    )
  })

  it("uses the global fetch by default", async () => {
    const network = vi.fn(async () => withLength("model"))
    vi.stubGlobal("fetch", network)
    await downloadMoonshineModel()
    expect(network).toHaveBeenCalledTimes(MOONSHINE_MODEL_FILES.length)
  })
})

describe("withMoonshineCache fetch", () => {
  it("recognises model files requested by URL object or Request, and passes others through", async () => {
    vi.stubGlobal("caches", fakeCaches().api)
    const network = vi.fn(async (input: RequestInfo | URL) => withLength(`net:${input instanceof Request ? input.url : String(input)}`))
    vi.stubGlobal("fetch", network)

    const seen = await withMoonshineCache(async () => [
      await (await fetch(new URL(ENCODER))).text(),
      await (await fetch(new Request(DECODER))).text(),
      await (await fetch(new Request("https://example.com/x"))).text(),
    ])
    expect(seen[0]).toContain(ENCODER)
    expect(seen[1]).toContain(DECODER)
    expect(seen[2]).toBe("net:https://example.com/x")
    await vi.waitFor(async () => expect((await moonshineModelStatus()).downloaded).toBe(true))
  })

  it("doesn't cache a failed response", async () => {
    const fake = fakeCaches()
    vi.stubGlobal("caches", fake.api)
    vi.stubGlobal("fetch", vi.fn(async () => new Response("oops", { status: 500 })))
    const status = await withMoonshineCache(async () => (await fetch(ENCODER)).status)
    expect(status).toBe(500)
    expect(fake.stores.get("debate-ai-models")?.size ?? 0).toBe(0)
  })

  it("still fetches from the network when the cache can't be opened", async () => {
    vi.stubGlobal("caches", fakeCaches({ failOpen: true }).api)
    vi.stubGlobal("fetch", vi.fn(async () => withLength("net")))
    expect(await withMoonshineCache(async () => (await fetch(ENCODER)).text())).toBe("net")
  })

  it("restores fetch when loading throws, but not over a fetch someone else installed", async () => {
    vi.stubGlobal("caches", fakeCaches().api)
    const original = vi.fn()
    vi.stubGlobal("fetch", original)
    await expect(
      withMoonshineCache(async () => {
        throw new Error("load failed")
      }),
    ).rejects.toThrow("load failed")
    expect(globalThis.fetch).toBe(original)

    const replacement = vi.fn()
    await withMoonshineCache(async () => {
      globalThis.fetch = replacement as unknown as typeof fetch
    })
    expect(globalThis.fetch).toBe(replacement)
  })
})
