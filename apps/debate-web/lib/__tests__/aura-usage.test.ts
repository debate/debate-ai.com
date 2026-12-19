/**
 * @fileoverview The per-account daily cap on Deepgram Aura (`lib/tts/aura-usage.ts`),
 * against a real in-memory SQLite database: 20 calls a day per account, a
 * fresh count each UTC day, accounts counted apart, and a failed call given back.
 */
import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { beforeEach, describe, expect, it } from "vite-plus/test"
import { forgetSchemaGuard } from "@/lib/database/schema-guard"
import { AURA_DAILY_LIMIT, auraQuota, consumeAuraCall, releaseAuraCall, utcDay } from "@/lib/tts/aura-usage"

async function freshDb() {
  const client = createClient({ url: ":memory:" })
  await client.execute(`CREATE TABLE "user" ("id" text PRIMARY KEY NOT NULL)`)
  await client.execute(`INSERT INTO "user" ("id") VALUES ('alice'), ('bob')`)
  return drizzle(client) as unknown as Parameters<typeof consumeAuraCall>[0]
}

const noon = new Date("2026-12-01T12:00:00Z")

describe("utcDay", () => {
  it("is the UTC calendar day", () => {
    expect(utcDay(new Date("2026-12-01T23:59:59Z"))).toBe("2026-12-01")
    expect(utcDay(new Date("2026-12-02T00:00:00Z"))).toBe("2026-12-02")
    expect(utcDay(new Date("2026-12-01T23:30:00-05:00"))).toBe("2026-12-02")
  })
})

describe("Aura daily limit", () => {
  beforeEach(() => forgetSchemaGuard("tts-aura-usage-table"))

  it("is 20 calls a day", () => {
    expect(AURA_DAILY_LIMIT).toBe(20)
  })

  it("allows 20 calls, counting down what is left, then refuses the 21st", async () => {
    const db = await freshDb()
    const first = await consumeAuraCall(db, "alice", { now: noon })
    expect(first).toMatchObject({ allowed: true, used: 1, remaining: 19, limit: 20, day: "2026-12-01" })
    for (let call = 2; call <= 20; call++) expect((await consumeAuraCall(db, "alice", { now: noon })).allowed).toBe(true)

    const over = await consumeAuraCall(db, "alice", { now: noon })
    expect(over).toMatchObject({ allowed: false, used: 20, remaining: 0 })
    // Refused calls are not counted.
    expect((await auraQuota(db, "alice", { now: noon })).used).toBe(20)
  })

  it("never lets concurrent requests past the limit", async () => {
    const db = await freshDb()
    const results = await Promise.all(Array.from({ length: 30 }, () => consumeAuraCall(db, "alice", { now: noon })))
    expect(results.filter((r) => r.allowed)).toHaveLength(20)
    expect((await auraQuota(db, "alice", { now: noon })).used).toBe(20)
  })

  it("counts each account on its own", async () => {
    const db = await freshDb()
    for (let call = 0; call < 20; call++) await consumeAuraCall(db, "alice", { now: noon })
    expect((await consumeAuraCall(db, "alice", { now: noon })).allowed).toBe(false)
    expect(await consumeAuraCall(db, "bob", { now: noon })).toMatchObject({ allowed: true, remaining: 19 })
  })

  it("starts a fresh count on the next UTC day", async () => {
    const db = await freshDb()
    for (let call = 0; call < 20; call++) await consumeAuraCall(db, "alice", { now: noon })
    expect((await consumeAuraCall(db, "alice", { now: noon })).allowed).toBe(false)
    const tomorrow = new Date("2026-12-02T00:00:01Z")
    expect(await consumeAuraCall(db, "alice", { now: tomorrow })).toMatchObject({ allowed: true, used: 1, day: "2026-12-02" })
  })

  it("reads the quota without spending a call", async () => {
    const db = await freshDb()
    expect(await auraQuota(db, "alice", { now: noon })).toMatchObject({ allowed: false, used: 0, remaining: 20 })
    await consumeAuraCall(db, "alice", { now: noon })
    expect(await auraQuota(db, "alice", { now: noon })).toMatchObject({ used: 1, remaining: 19 })
  })

  it("gives back a call, never below zero", async () => {
    const db = await freshDb()
    await consumeAuraCall(db, "alice", { now: noon })
    await releaseAuraCall(db, "alice", noon)
    expect((await auraQuota(db, "alice", { now: noon })).used).toBe(0)
    await releaseAuraCall(db, "alice", noon)
    expect((await auraQuota(db, "alice", { now: noon })).used).toBe(0)
  })

  it("honours a custom limit", async () => {
    const db = await freshDb()
    expect((await consumeAuraCall(db, "alice", { now: noon, limit: 1 })).allowed).toBe(true)
    expect((await consumeAuraCall(db, "alice", { now: noon, limit: 1 })).allowed).toBe(false)
  })
})
