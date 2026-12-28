import { beforeEach, describe, expect, it } from "vite-plus/test"

import { documents, session, user } from "@/lib/database/schema"
import { freshDb, type DB } from "../helpers/db"
import { loadSiteUsageTotals, loadUserUsage, loadUserUsagePage, USAGE_KEYS } from "../../src/lib/user-usage"

const joined = (day: number) => new Date(Date.UTC(2026, 0, day))

let db: DB

async function seed() {
  await db.insert(user).values([
    { id: "u1", name: "Ada 100%", email: "ada@example.com", createdAt: joined(1), updatedAt: joined(1), isAnonymous: false },
    { id: "u2", name: "Bo", email: "bo@example.com", createdAt: joined(2), updatedAt: joined(2), isAnonymous: false },
    { id: "u3", name: "Guest", email: "guest@example.com", createdAt: joined(3), updatedAt: joined(3), isAnonymous: true },
  ])
  await db.insert(documents).values([
    { userId: "u1", title: "One" },
    { userId: "u1", title: "Two" },
    { userId: "u2", title: "Three" },
  ])
  await db.insert(session).values({
    id: "s1",
    userId: "u2",
    token: "tok",
    expiresAt: joined(30),
    createdAt: joined(2),
    updatedAt: new Date("2026-02-03T00:00:00Z"),
  })
}

beforeEach(async () => {
  db = await freshDb()
  await seed()
})

const ids = (result: { users: { id: string }[] }) => result.users.map((row) => row.id)

describe("loadUserUsagePage", () => {
  it("sorts newest first by default and counts every account", async () => {
    const result = await loadUserUsagePage(db, { page: 1, limit: 10 })
    expect(ids(result)).toEqual(["u3", "u2", "u1"])
    expect(result.matchedUsers).toBe(3)
  })

  it("sorts by a usage column in either direction and falls back on unknown sorts", async () => {
    expect(ids(await loadUserUsagePage(db, { page: 1, limit: 10, sort: "docs", dir: "asc" }))[2]).toBe("u1")
    expect(ids(await loadUserUsagePage(db, { page: 1, limit: 10, sort: "docs", dir: "desc" }))[0]).toBe("u1")
    expect(ids(await loadUserUsagePage(db, { page: 1, limit: 10, sort: "nope" }))).toEqual(["u3", "u2", "u1"])
  })

  it("reports saved work, sessions and last activity per account", async () => {
    const { users } = await loadUserUsagePage(db, { page: 1, limit: 10, sort: "name", dir: "asc" })
    const byId = Object.fromEntries(users.map((row: { id: string }) => [row.id, row] as const))
    expect(byId.u1).toMatchObject({ docs: 2, total: 2, sessions: 0, lastActiveAt: null })
    expect(byId.u2).toMatchObject({ docs: 1, sessions: 1, lastActiveAt: "2026-02-03T00:00:00.000Z" })
  })

  it("searches names and emails and treats % literally", async () => {
    expect(ids(await loadUserUsagePage(db, { page: 1, limit: 10, search: "100%" }))).toEqual(["u1"])
    expect(ids(await loadUserUsagePage(db, { page: 1, limit: 10, search: "bo@" }))).toEqual(["u2"])
    const literal = await loadUserUsagePage(db, { page: 1, limit: 10, search: "%" })
    expect(ids(literal)).toEqual(["u1"])
  })

  it("hides anonymous accounts and combines with the search", async () => {
    const result = await loadUserUsagePage(db, { page: 1, limit: 10, hideAnonymous: true })
    expect(ids(result).sort()).toEqual(["u1", "u2"])
    expect(result.matchedUsers).toBe(2)
    expect(ids(await loadUserUsagePage(db, { page: 1, limit: 10, hideAnonymous: true, search: "guest" }))).toEqual([])
  })

  it("pages through the directory", async () => {
    const second = await loadUserUsagePage(db, { page: 2, limit: 2 })
    expect(ids(second)).toEqual(["u1"])
    expect(second.matchedUsers).toBe(3)
  })
})

describe("loadUserUsage", () => {
  it("returns one account's profile with updatedAt", async () => {
    const found = await loadUserUsage(db, "u2")
    expect(found).toMatchObject({ id: "u2", docs: 1, sessions: 1, lastActiveAt: "2026-02-03T00:00:00.000Z" })
    expect(found?.updatedAt).toBeInstanceOf(Date)
  })

  it("has a null last-active time for an account that never signed in", async () => {
    expect((await loadUserUsage(db, "u1"))?.lastActiveAt).toBeNull()
  })

  it("returns null for an unknown account", async () => {
    expect(await loadUserUsage(db, "missing")).toBeNull()
  })
})

describe("loadSiteUsageTotals", () => {
  it("omits sessions and counts users, monthly active users, practice rounds, video redos, and activity", async () => {
    const totals = await loadSiteUsageTotals(db, new Date("2026-02-15T00:00:00Z"))
    expect("sessions" in totals).toBe(false)
    expect(totals).toMatchObject({
      users: 3,
      monthlyActiveUsers: 1,
      practiceRoundsVsAi: 0,
      practiceRoundsVsHumans: 0,
      videoRebuttalRedos: 0,
      docs: 3,
      activity: 3,
    })
    for (const key of USAGE_KEYS) expect(typeof totals[key]).toBe("number")
  })
})
