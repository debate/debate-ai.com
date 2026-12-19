import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { sql } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

vi.mock("@/lib/database/context", () => ({
  getCloudflareContext: () => undefined,
  getDBFromContext: () => undefined,
  getCorpusDBFromContext: () => undefined,
}))

import {
  CaselistApiError,
  type CaselistClient,
  type CaselistSchool,
  type CaselistTeam,
} from "@debate-ai/research-evidence/src/caselist/caselist-api"
import {
  acquireScrapeLock,
  coolingTeamKeys,
  FILE_GAP_MS,
  getRankedScrapeStatus,
  RANKED_SCRAPE_CRON,
  RATE_LIMIT_WAIT_MS,
  releaseScrapeLock,
  runRankedScrape,
  setRankedScrapePaused,
  TEAMS_PER_RUN,
  type ScrapeRunSummary,
} from "../hourly-ranked-scrape"
import type { RankedScrapeTeam } from "../ranked-caselist-scrape"
import {
  type CaselistFileBucket,
  readStoredTeamCaselist,
  resetCaselistTeamTables,
  teamLookupKey,
} from "../team-caselist-sync"

const OUR_FILE = "hspf26/Emory/GaYo/Emory-GaYo-Pro-Glenbrooks-Round-3.docx"
const THEIR_FILE = "hspf26/Carrollton/MaGu/Carrollton-MaGu-Con-Glenbrooks-Round-3.docx"

const school = (id: number, name: string): CaselistSchool => ({
  school_id: id,
  caselist_id: 1,
  name,
  display_name: name,
  state: "TX",
})
const SCHOOLS = [school(1, "Emory"), school(2, "Carrollton")]
const TEAMS: Record<string, CaselistTeam[]> = {
  Emory: [{ team_id: 1, school_id: 1, name: "GaYo", display_name: "Emory GaYo", debater1_last: "Gannon", debater2_last: "Young" }],
  Carrollton: [{ team_id: 2, school_id: 2, name: "MaGu", display_name: "Carrollton MaGu", debater1_last: "Mathur", debater2_last: "Gupta" }],
}

interface FakeOptions {
  /** Called on each download; throw to simulate openCaselist. */
  onDownload?: (path: string, count: number) => void
  onRounds?: () => void
}

function fakeClient(options: FakeOptions = {}): CaselistClient & { calls: string[]; downloaded: string[] } {
  const calls: string[] = []
  const downloaded: string[] = []
  const log = <T>(name: string, value: T) => {
    calls.push(name)
    return Promise.resolve(value)
  }
  return {
    calls,
    downloaded,
    token: () => Promise.resolve("t"),
    caselists: () =>
      log("caselists", [
        { caselist_id: 1, name: "hspf26", display_name: "HS PF 2026-27", year: 2026, event: "pf", level: "hs", team_size: 2, archived: false },
      ]),
    schools: (caselist) => log(`schools:${caselist}`, SCHOOLS),
    teams: (_caselist, name) => log(`teams:${name}`, TEAMS[name] ?? []),
    team: (_caselist, name, team) => log(`team:${name}/${team}`, TEAMS[name].find((entry) => entry.name === team)!),
    rounds: (_caselist, name) => {
      options.onRounds?.()
      return log(
        `rounds:${name}`,
        name === "Emory"
          ? [{ round_id: 1, team_id: 1, side: "A", tournament: "Glenbrooks", round: "3", opponent: "Carrollton MG", judge: "J", report: "Pro", opensource: OUR_FILE, video: null, created_at: "2026-11-01" }]
          : [{ round_id: 2, team_id: 2, side: "N", tournament: "Glenbrooks 2026", round: "3", opponent: "Emory Gannon Young", judge: "J", report: "Con", opensource: THEIR_FILE, video: null, created_at: "2026-11-01" }],
      )
    },
    cites: () => log("cites", []),
    downloads: () => Promise.reject(new Error("unused")),
    download: async (path) => {
      downloaded.push(path)
      options.onDownload?.(path, downloaded.length)
      return new Response(new Uint8Array([1, 2, 3]))
    },
  }
}

function fakeBucket(): CaselistFileBucket & { objects: Map<string, unknown> } {
  const objects = new Map<string, unknown>()
  return {
    objects,
    put: async (key, value) => {
      objects.set(key, value)
    },
    get: async () => null,
  }
}

const emory: RankedScrapeTeam = { dataset: "hspf", school: "Emory", team: "Gannon & Young", rank: 1 }
const carrollton: RankedScrapeTeam = { dataset: "hspf", school: "Carrollton", team: "Mathur & Gupta", rank: 2 }
const ghost: RankedScrapeTeam = { dataset: "hspf", school: "Nowhere High", team: "Smith & Jones", rank: 3 }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const freshDb = () => drizzle(createClient({ url: ":memory:" })) as any

/** A clock that only moves when the job sleeps. */
function fakeClock(start = 1_800_000_000_000) {
  let t = start
  const sleeps: number[] = []
  return {
    now: () => t,
    sleep: async (ms: number) => {
      sleeps.push(ms)
      t += ms
    },
    sleeps,
    advance: (ms: number) => {
      t += ms
    },
  }
}

const finished = (result: Awaited<ReturnType<typeof runRankedScrape>>): ScrapeRunSummary => {
  if ("skipped" in result) throw new Error(`run skipped: ${result.skipped}`)
  return result
}

beforeEach(() => resetCaselistTeamTables())

describe("hourly ranked caselist scrape", () => {
  it("is scheduled hourly", () => {
    expect(RANKED_SCRAPE_CRON.split(" ").slice(1)).toEqual(["*", "*", "*", "*"])
    expect(TEAMS_PER_RUN).toBe(100)
  })

  it("scrapes a team, finds its opponent's page and downloads both speech docs, paced", async () => {
    const db = freshDb()
    const client = fakeClient()
    const bucket = fakeBucket()
    const clock = fakeClock()
    const summary = finished(
      await runRankedScrape({ db, client, bucket, now: clock.now, sleep: clock.sleep, loadQueue: async () => [emory], schoolNames: async () => [] }),
    )
    expect(summary).toMatchObject({ teamsProcessed: 1, teamsWithPages: 1, opponentPagesFound: 1, docsStored: 2, docsFailed: 0, remaining: 0, stopReason: "queue-empty" })
    expect(client.downloaded).toEqual([OUR_FILE, THEIR_FILE])
    expect(bucket.objects.has(`caselist-files/${OUR_FILE}`)).toBe(true)
    expect(bucket.objects.has(`caselist-files/${THEIR_FILE}`)).toBe(true)
    // One gap between the two downloads, never less than the ten-a-minute spacing.
    expect(clock.sleeps).toEqual([FILE_GAP_MS])

    const stored = await readStoredTeamCaselist(db, { dataset: "hspf", school: "Emory", team: "Gannon & Young" })
    expect(stored).toBeTruthy()

    const status = await getRankedScrapeStatus(db, clock.now())
    expect(status).toMatchObject({ paused: false, running: false, inFlight: null, teamsPerRun: 100 })
    expect(status.lastRun).toMatchObject({ teamsProcessed: 1, docsStored: 2, stopReason: "queue-empty" })
  })

  it("puts a team with no page this season on cooldown so it does not take every run's slot", async () => {
    const db = freshDb()
    const clock = fakeClock()
    const summary = finished(
      await runRankedScrape({ db, client: fakeClient(), bucket: fakeBucket(), now: clock.now, sleep: clock.sleep, loadQueue: async () => [ghost] }),
    )
    expect(summary).toMatchObject({ teamsProcessed: 1, teamsWithPages: 0, docsStored: 0 })
    const cooling = await coolingTeamKeys(db, Math.floor(clock.now() / 1000))
    expect(cooling.has(teamLookupKey("hspf", "Nowhere High", "Smith & Jones"))).toBe(true)
    clock.advance(8 * 24 * 60 * 60 * 1000)
    expect((await coolingTeamKeys(db, Math.floor(clock.now() / 1000))).size).toBe(0)
  })

  it("stops at the time budget inside a team and finishes that team first next run", async () => {
    const db = freshDb()
    const client = fakeClient()
    const bucket = fakeBucket()
    const clock = fakeClock()
    const common = { db, client, bucket, now: clock.now, sleep: clock.sleep, schoolNames: async () => [] }

    // Room for one download only: the second is refused before it starts.
    const first = finished(
      await runRankedScrape({ ...common, timeBudgetMs: FILE_GAP_MS * 2 - 1, loadQueue: async () => [emory, carrollton] }),
    )
    expect(first).toMatchObject({ teamsProcessed: 0, docsStored: 1, stopReason: "out-of-time", remaining: 2 - 1 })
    expect(client.downloaded).toEqual([OUR_FILE])
    const mid = await getRankedScrapeStatus(db, clock.now())
    expect(mid.inFlight).toMatchObject({ school: "Emory" })

    const emoryRoundCalls = () => client.calls.filter((call) => call === "rounds:Emory").length
    const before = emoryRoundCalls()
    const second = finished(await runRankedScrape({ ...common, loadQueue: async () => [emory, carrollton] }))
    // Emory is finished first (just its missing doc, no second pages sync), then Carrollton.
    expect(client.downloaded).toEqual([OUR_FILE, THEIR_FILE])
    expect(emoryRoundCalls()).toBe(before)
    expect(second).toMatchObject({ teamsProcessed: 2, stopReason: "queue-empty", remaining: 0 })
    expect((await getRankedScrapeStatus(db, clock.now())).inFlight).toBeNull()
  })

  it("takes at most the team cap and reports how many remain", async () => {
    const db = freshDb()
    const clock = fakeClock()
    const summary = finished(
      await runRankedScrape({
        db,
        client: fakeClient(),
        bucket: fakeBucket(),
        now: clock.now,
        sleep: clock.sleep,
        teamsPerRun: 2,
        loadQueue: async () => [ghost, { ...ghost, school: "Nowhere Two" }, { ...ghost, school: "Nowhere Three" }],
      }),
    )
    expect(summary).toMatchObject({ teamsProcessed: 2, stopReason: "team-cap", remaining: 1 })
  })

  it("skips when another run holds the lock, and takes over a lock that has expired", async () => {
    const db = freshDb()
    const clock = fakeClock()
    expect(await acquireScrapeLock(db, "other-run", clock.now())).toBe(true)
    expect(await acquireScrapeLock(db, "second-run", clock.now() + 1000)).toBe(false)
    const client = fakeClient()
    const skipped = await runRankedScrape({ db, client, bucket: fakeBucket(), now: clock.now, sleep: clock.sleep, loadQueue: async () => [emory] })
    expect(skipped).toEqual({ skipped: "locked" })
    expect(client.calls).toEqual([])
    expect((await getRankedScrapeStatus(db, clock.now())).running).toBe(true)

    clock.advance(21 * 60 * 1000)
    const run = finished(
      await runRankedScrape({ db, client, bucket: fakeBucket(), now: clock.now, sleep: clock.sleep, loadQueue: async () => [], schoolNames: async () => [] }),
    )
    expect(run.stopReason).toBe("queue-empty")
    expect((await getRankedScrapeStatus(db, clock.now())).running).toBe(false)
  })

  it("only releases a lock it owns", async () => {
    const db = freshDb()
    await acquireScrapeLock(db, "a", Date.now())
    await releaseScrapeLock(db, "b")
    expect((await getRankedScrapeStatus(db)).running).toBe(true)
    await releaseScrapeLock(db, "a")
    expect((await getRankedScrapeStatus(db)).running).toBe(false)
  })

  it("does nothing while paused, and stops between teams when paused mid-run", async () => {
    const db = freshDb()
    const clock = fakeClock()
    await setRankedScrapePaused(db, true)
    const client = fakeClient()
    const idle = await runRankedScrape({ db, client, bucket: fakeBucket(), now: clock.now, sleep: clock.sleep, loadQueue: async () => [emory] })
    expect(idle).toEqual({ skipped: "paused" })
    expect(client.calls).toEqual([])
    expect((await getRankedScrapeStatus(db)).paused).toBe(true)

    await setRankedScrapePaused(db, false)
    const pausing = fakeClient({ onDownload: (_path, count) => void (count === 2 && setRankedScrapePaused(db, true)) })
    const summary = finished(
      await runRankedScrape({ db, client: pausing, bucket: fakeBucket(), now: clock.now, sleep: clock.sleep, loadQueue: async () => [emory, carrollton], schoolNames: async () => [] }),
    )
    expect(summary).toMatchObject({ stopReason: "paused", teamsProcessed: 1, remaining: 1 })
  })

  it("waits out one 429 from openCaselist, then retries the download", async () => {
    const db = freshDb()
    const clock = fakeClock()
    const client = fakeClient({
      onDownload: (_path, count) => {
        if (count === 1) throw new CaselistApiError("slow down", 429, "download")
      },
    })
    const summary = finished(
      await runRankedScrape({ db, client, bucket: fakeBucket(), now: clock.now, sleep: clock.sleep, loadQueue: async () => [emory], schoolNames: async () => [] }),
    )
    expect(clock.sleeps).toContain(RATE_LIMIT_WAIT_MS)
    expect(summary).toMatchObject({ docsStored: 2, docsFailed: 0, stopReason: "queue-empty" })
  })

  it("ends the run, keeping the team to resume, when openCaselist keeps answering 429", async () => {
    const db = freshDb()
    const clock = fakeClock()
    const client = fakeClient({
      onDownload: () => {
        throw new CaselistApiError("slow down", 429, "download")
      },
    })
    const summary = finished(
      await runRankedScrape({ db, client, bucket: fakeBucket(), now: clock.now, sleep: clock.sleep, loadQueue: async () => [emory], schoolNames: async () => [] }),
    )
    expect(summary).toMatchObject({ stopReason: "rate-limited", teamsProcessed: 0 })
    expect((await getRankedScrapeStatus(db, clock.now())).inFlight).toMatchObject({ school: "Emory" })
  })

  it("stops when the login is refused and counts a failing team without ending the run", async () => {
    const clock = fakeClock()
    const refused = fakeClient({
      onRounds: () => {
        throw new CaselistApiError("no", 401, "rounds")
      },
    })
    const first = finished(
      await runRankedScrape({ db: freshDb(), client: refused, bucket: fakeBucket(), now: clock.now, sleep: clock.sleep, loadQueue: async () => [emory] }),
    )
    expect(first.stopReason).toBe("login-refused")

    const broken = fakeClient({
      onRounds: () => {
        throw new Error("boom")
      },
    })
    const db = freshDb()
    const second = finished(
      await runRankedScrape({ db, client: broken, bucket: fakeBucket(), now: clock.now, sleep: clock.sleep, loadQueue: async () => [emory, carrollton] }),
    )
    expect(second).toMatchObject({ teamsFailed: 2, stopReason: "queue-empty" })
    expect((await coolingTeamKeys(db, Math.floor(clock.now() / 1000))).size).toBe(2)
  })

  it("keeps its bookkeeping out of the caselist tables", async () => {
    const db = freshDb()
    await runRankedScrape({ db, client: fakeClient(), bucket: fakeBucket(), loadQueue: async () => [] })
    const tables = (await db.all(sql`SELECT name FROM sqlite_master WHERE name LIKE 'caselist_scrape_%' ORDER BY name`)) as { name: string }[]
    expect(tables.map((table) => table.name)).toEqual(["caselist_scrape_skips", "caselist_scrape_state"])
  })
})
