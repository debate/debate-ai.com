/**
 * @fileoverview `/api/admin/caselist-ranked-scrape`: the queue plus the hourly
 * cron's status on GET, and the pause switch on POST.
 */
import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { sql } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

const state = vi.hoisted(() => ({
  allowed: true,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: null as any,
}))

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => state.db,
  getCorpusDBFromContext: async () => state.db, getCloudflareContext: () => undefined }))
vi.mock("@/lib/admin/debate-card-import", () => ({
  authorizeCardImport: async () => ({ allowed: state.allowed, actor: "admin" }),
}))
vi.mock("@/lib/caselist/team-caselist", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/caselist/team-caselist")>()),
  openCaselistClient: async () => ({}),
}))
vi.mock("@/lib/caselist/ranked-scrape-queue", () => ({
  loadRankedScrapeQueue: async () => ({
    season: 2026,
    skipped: 1,
    teams: [
      { dataset: "hspf", school: "Harker", team: "Kim & Lee", rank: 1 },
      { dataset: "hspf", school: "Strake", team: "Ng & Ho", rank: 2 },
    ],
  }),
}))

const route = await import("@/app/api/admin/caselist-ranked-scrape/route")
const { ensureScrapeStateTables } = await import("@/lib/caselist/hourly-ranked-scrape")
const { teamLookupKey } = await import("@/lib/caselist/team-caselist-sync")

const post = (body: unknown) =>
  route.POST(new Request("https://debate-ai.com/api/admin/caselist-ranked-scrape", { method: "POST", body: JSON.stringify(body) }) as never)
const get = () => route.GET(new Request("https://debate-ai.com/api/admin/caselist-ranked-scrape") as never)

beforeEach(() => {
  state.allowed = true
  state.db = drizzle(createClient({ url: ":memory:" }))
})

describe("/api/admin/caselist-ranked-scrape", () => {
  it("is for admins only", async () => {
    state.allowed = false
    expect((await get()).status).toBe(403)
    expect((await post({ paused: true })).status).toBe(403)
  })

  it("answers the queue with the hourly job's schedule and how many teams it has left", async () => {
    await ensureScrapeStateTables(state.db)
    await state.db.run(
      sql`INSERT INTO "caselist_scrape_skips" ("lookup_key", "reason", "retry_after")
          VALUES (${teamLookupKey("hspf", "Strake", "Ng & Ho")}, 'no-page', ${Math.floor(Date.now() / 1000) + 3600})`,
    )
    const body = await (await get()).json()
    expect(body).toMatchObject({ configured: true, season: 2026, remaining: 2, skipped: 1 })
    expect(body.hourly).toMatchObject({ teamsPerRun: 100, paused: false, running: false, lastRun: null, inFlight: null, remaining: 1 })
  })

  it("pauses and resumes the hourly job", async () => {
    expect(await (await post({ paused: true })).json()).toEqual({ paused: true })
    expect((await (await get()).json()).hourly.paused).toBe(true)
    await post({ paused: false })
    expect((await (await get()).json()).hourly.paused).toBe(false)
  })

  it("rejects a body that is not { paused: boolean }", async () => {
    expect((await post({ paused: "yes" })).status).toBe(400)
    expect((await route.POST(new Request("https://debate-ai.com/x", { method: "POST", body: "nope" }) as never)).status).toBe(400)
  })
})
