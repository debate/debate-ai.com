/**
 * @fileoverview `POST /api/tts`: Kokoro (QwkSearch) is the default voice and
 * Deepgram Aura on Workers AI is opt-in, capped at 20 calls a day per account.
 * Past the cap, signed out, unconfigured or failing, an Aura request is spoken
 * by Kokoro with no error. Runs the real limiter on an in-memory SQLite.
 */
import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { forgetSchemaGuard } from "@/lib/database/schema-guard"

let signedInAs: string | null = "user-1"
let env: Record<string, unknown> = {}
let db: ReturnType<typeof drizzle>
let dbBroken = false

vi.mock("@/lib/auth/session", () => ({
  getSession: async () => (signedInAs ? { user: { id: signedInAs } } : null),
}))
vi.mock("@/lib/database/context", () => ({
  getCloudflareContext: () => ({ env }),
  getDBFromContext: async () => {
    if (dbBroken) throw new Error("D1 unavailable")
    return db
  },
  getCorpusDBFromContext: async () => {
    if (dbBroken) throw new Error("D1 unavailable")
    return db
  },
}))
vi.mock("@/lib/env", () => ({ getEnv: () => undefined }))
vi.mock("@/lib/qwksearch/store", () => ({ loadConnection: async () => null }))

const { POST } = await import("@/app/api/tts/route")
const { AURA_DAILY_LIMIT, auraQuota } = await import("@/lib/tts/aura-usage")

const speak = (body: Record<string, unknown>) =>
  POST(
    new Request("https://d.ebate.app/api/tts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  )

const text = "Activism forecloses persuasion."
const docsVoice = { text, provider: "deepgram", voice: "luna", route: "cloudflare" }
const kokoroVoice = { text, provider: "kokoro", voice: "af_heart" }

let qwksearchCalls: Array<Record<string, unknown>>
let qwksearchStatus: number

function kokoroReply(): Response {
  if (qwksearchStatus !== 200) return new Response(JSON.stringify({ error: "nope" }), { status: qwksearchStatus })
  return new Response(new Uint8Array([9, 9]), { headers: { "Content-Type": "audio/wav" } })
}

async function usedToday(userId = "user-1") {
  return (await auraQuota(db as never, userId)).used
}

describe("POST /api/tts", () => {
  beforeEach(async () => {
    signedInAs = "user-1"
    env = {}
    dbBroken = false
    qwksearchStatus = 200
    qwksearchCalls = []
    const client = createClient({ url: ":memory:" })
    await client.execute(`CREATE TABLE "user" ("id" text PRIMARY KEY NOT NULL)`)
    await client.execute(`INSERT INTO "user" ("id") VALUES ('user-1'), ('user-2')`)
    db = drizzle(client)
    forgetSchemaGuard("tts-aura-usage-table")
    vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init?: RequestInit) => {
        qwksearchCalls.push(JSON.parse(String(init?.body)))
        return kokoroReply()
      }),
    )
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  describe("Kokoro by default", () => {
    it("speaks a Kokoro request through QwkSearch's Kokoro and never touches Workers AI", async () => {
      const run = vi.fn()
      env = { AI: { run } }
      const res = await speak(kokoroVoice)
      expect(res.status).toBe(200)
      expect(res.headers.get("x-tts-backend")).toBe("qwksearch")
      expect(res.headers.get("x-tts-provider")).toBe("kokoro")
      expect(res.headers.get("x-tts-aura-remaining")).toBeNull()
      expect(qwksearchCalls).toEqual([{ text, provider: "kokoro", voice: "af_heart" }])
      expect(run).not.toHaveBeenCalled()
      expect(await usedToday()).toBe(0)
    })

    it("treats a request with no provider as Kokoro", async () => {
      const run = vi.fn()
      env = { AI: { run } }
      const res = await speak({ text })
      expect(res.status).toBe(200)
      expect(run).not.toHaveBeenCalled()
      expect(qwksearchCalls).toEqual([{ text, provider: "kokoro" }])
    })

    it("does not fall back to Aura when Kokoro is unavailable: 503, or 429 for QwkSearch's guest limit", async () => {
      const run = vi.fn()
      env = { AI: { run } }
      qwksearchStatus = 500
      expect((await speak(kokoroVoice)).status).toBe(503)
      qwksearchStatus = 429
      expect((await speak(kokoroVoice)).status).toBe(429)
      expect(run).not.toHaveBeenCalled()
    })
  })

  describe("Deepgram Aura, opt-in", () => {
    it("speaks through the AI binding with the requested Aura speaker and reports what is left", async () => {
      const run = vi.fn(async () => new Uint8Array([1, 2, 3]))
      env = { AI: { run } }
      const res = await speak(docsVoice)
      expect(res.status).toBe(200)
      expect(res.headers.get("content-type")).toBe("audio/mpeg")
      expect(res.headers.get("x-tts-backend")).toBe("cloudflare")
      expect(res.headers.get("x-tts-provider")).toBe("deepgram")
      expect(res.headers.get("x-tts-aura-limit")).toBe("20")
      expect(res.headers.get("x-tts-aura-remaining")).toBe("19")
      expect(run).toHaveBeenCalledWith("@cf/deepgram/aura-1", { text, speaker: "luna" })
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]))
      expect(qwksearchCalls).toEqual([])
      expect(await usedToday()).toBe(1)
    })

    it("allows 20 Aura calls a day per account, then speaks Kokoro with no error", async () => {
      const run = vi.fn(async () => new Uint8Array([1]))
      env = { AI: { run } }
      for (let call = 1; call <= AURA_DAILY_LIMIT; call++) {
        const res = await speak(docsVoice)
        expect(res.headers.get("x-tts-provider")).toBe("deepgram")
        expect(res.headers.get("x-tts-aura-remaining")).toBe(String(AURA_DAILY_LIMIT - call))
      }
      expect(run).toHaveBeenCalledTimes(20)

      const over = await speak(docsVoice)
      expect(over.status).toBe(200)
      expect(over.headers.get("x-tts-backend")).toBe("qwksearch")
      expect(over.headers.get("x-tts-provider")).toBe("kokoro")
      expect(over.headers.get("x-tts-aura-remaining")).toBe("0")
      expect(run).toHaveBeenCalledTimes(20)
      // The Aura voice name is not sent to Kokoro.
      expect(qwksearchCalls).toEqual([{ text, provider: "kokoro" }])
    })

    it("counts accounts separately", async () => {
      env = { AI: { run: vi.fn(async () => new Uint8Array([1])) } }
      for (let call = 0; call < AURA_DAILY_LIMIT; call++) await speak(docsVoice)
      expect((await speak(docsVoice)).headers.get("x-tts-provider")).toBe("kokoro")
      signedInAs = "user-2"
      const other = await speak(docsVoice)
      expect(other.headers.get("x-tts-provider")).toBe("deepgram")
      expect(other.headers.get("x-tts-aura-remaining")).toBe("19")
    })

    it("speaks Kokoro for a signed-out reader, without running the model", async () => {
      const run = vi.fn()
      env = { AI: { run } }
      signedInAs = null
      const res = await speak(docsVoice)
      expect(res.status).toBe(200)
      expect(res.headers.get("x-tts-provider")).toBe("kokoro")
      expect(run).not.toHaveBeenCalled()
    })

    it("never uses Aura when the client pins the QwkSearch route", async () => {
      const run = vi.fn()
      env = { AI: { run } }
      const res = await speak({ ...docsVoice, route: "qwksearch" })
      expect(res.headers.get("x-tts-provider")).toBe("kokoro")
      expect(run).not.toHaveBeenCalled()
    })

    it("falls back to Kokoro, and gives the call back, when Workers AI throws", async () => {
      env = { AI: { run: async () => { throw new Error("capacity") } } }
      const res = await speak(docsVoice)
      expect(res.status).toBe(200)
      expect(res.headers.get("x-tts-provider")).toBe("kokoro")
      expect(res.headers.get("x-tts-aura-remaining")).toBe("20")
      expect(await usedToday()).toBe(0)
    })

    it("falls back to Kokoro when neither the binding nor an API token is configured, without spending a call", async () => {
      const res = await speak(docsVoice)
      expect(res.status).toBe(200)
      expect(res.headers.get("x-tts-provider")).toBe("kokoro")
      expect(await usedToday()).toBe(0)
    })

    it("keeps Aura off, rather than uncapped, when the usage count can't be read", async () => {
      const run = vi.fn(async () => new Uint8Array([1]))
      env = { AI: { run } }
      dbBroken = true
      const res = await speak(docsVoice)
      expect(res.status).toBe(200)
      expect(res.headers.get("x-tts-provider")).toBe("kokoro")
      expect(run).not.toHaveBeenCalled()
    })

    it("answers 503 with the reason only when Kokoro fails too", async () => {
      env = { AI: { run: async () => { throw new Error("capacity") } } }
      qwksearchStatus = 500
      const res = await speak(docsVoice)
      expect(res.status).toBe(503)
      expect((await res.json()).error).toBe("qwksearch answered 500.")
    })
  })
})
