/**
 * @fileoverview The hourly "scrape caselists by rank" cron: the admin Imports
 * card's scrape, run on a schedule so nobody has to keep a tab open.
 *
 * Each run takes the next unsaved ranked teams (current season, highest rank
 * first — {@link loadRankedScrapeQueue}, the same queue the card shows), at
 * most {@link TEAMS_PER_RUN}, and walks them in order. For each team it runs
 * the card's own steps, reusing their code: `syncTeamPages` (the team's
 * rounds and cites), then the opponent phase (`planOpponentSync` and
 * `syncOpponentRounds`: the opponents' pages), then `syncTeamFile` for every
 * open-source speech doc, the team's and its opponents', so the team's debates
 * are complete before the next team starts.
 *
 * **Time.** openCaselist serves ten downloads a minute and a cron invocation
 * may run 15 minutes, so a run stores at most about 70 documents. It stops at
 * {@link RUN_BUDGET_MS} however many teams that covered; the 100-team cap is a
 * ceiling, not a target.
 *
 * **Resumable.** A team's page is saved before its documents are, and a saved
 * team leaves the queue, so the team being worked on is kept in the
 * `in-flight` state row (with the opponent rounds already tried and the
 * opponent pages found). The next run finishes it first. A team with no
 * openCaselist page (or one that errored) is put on cooldown in
 * `caselist_scrape_skips`, so the same unlucky teams do not take every run's
 * slots.
 *
 * **One run at a time.** A `lock` row with an expiry is taken with one
 * conditional upsert; a run that cannot take it logs and returns.
 *
 * **Pause.** The `paused` row, set from the admin card, is checked before the
 * run and again between teams.
 *
 * `wrangler.jsonc` schedules {@link RANKED_SCRAPE_CRON}; the `scheduled`
 * export in `worker/index.ts` routes it here.
 *
 * @module lib/caselist/hourly-ranked-scrape
 */

import { sql } from "drizzle-orm"
import { CaselistApiError, type CaselistClient } from "@debate-ai/research-evidence/src/caselist/caselist-api"
import { getDBFromContext, getCorpusDBFromContext } from "@/lib/database/context"
import { describeError } from "@/lib/database/errors"
import { getCardTextBucket } from "@/lib/search/card-text-store"
import { MAX_OPPONENT_BATCH, planOpponentSync, syncOpponentRounds } from "./opponent-sync"
import type { RankedScrapeTeam } from "./ranked-caselist-scrape"
import { openCaselistClient } from "./team-caselist"
import {
  type CaselistFileBucket,
  ensureCaselistTeamTables,
  pendingFiles,
  syncTeamFile,
  syncTeamPages,
  teamLookupKey,
} from "./team-caselist-sync"

type Database = Awaited<ReturnType<typeof getDBFromContext>>

/** Every hour at :45, off the other crons. Must match wrangler.jsonc's `triggers.crons`. */
export const RANKED_SCRAPE_CRON = "45 * * * *"

/** Teams one run starts at most. */
export const TEAMS_PER_RUN = 100

/** Wall-clock budget of a run: under the 15 minutes a cron invocation may last. */
export const RUN_BUDGET_MS = 13 * 60 * 1000

/** openCaselist allows ten downloads a minute per account. */
export const FILE_GAP_MS = 6500
export const RATE_LIMIT_WAIT_MS = 61_000

/** A lock older than this is a run that died; it is taken over. */
export const LOCK_TTL_MS = 20 * 60 * 1000

/** How long a team with no page this season (or an error) is left out of the queue. */
export const NO_PAGE_RETRY_SECONDS = 7 * 24 * 60 * 60
export const ERROR_RETRY_SECONDS = 24 * 60 * 60

/** Teams in a row that must fail before a run gives up (openCaselist is down). */
const MAX_CONSECUTIVE_FAILURES = 3

const ACTOR = "cron:ranked-caselist-scrape"

export const SCRAPE_STATE_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "caselist_scrape_state" (
  "key" text PRIMARY KEY NOT NULL,
  "value" text NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS "caselist_scrape_skips" (
  "lookup_key" text PRIMARY KEY NOT NULL,
  "reason" text NOT NULL,
  "retry_after" integer NOT NULL
)`,
]

const ensured = new WeakMap<object, Promise<void>>()

/** Creates the job's bookkeeping tables once per database handle; a failure is forgotten and retried. */
export function ensureScrapeStateTables(db: Database): Promise<void> {
  let pending = ensured.get(db as object)
  if (!pending) {
    pending = (async () => {
      for (const statement of SCRAPE_STATE_DDL) await db.run(sql.raw(statement))
    })()
    ensured.set(db as object, pending)
    pending.catch(() => ensured.delete(db as object))
  }
  return pending
}

// ── State rows ───────────────────────────────────────────────────────────────

async function readState(db: Database, key: string): Promise<string | null> {
  const rows = (await db.all(sql`SELECT "value" FROM "caselist_scrape_state" WHERE "key" = ${key}`)) as { value: string }[]
  return rows[0]?.value ?? null
}

async function writeState(db: Database, key: string, value: string): Promise<void> {
  await db.run(
    sql`INSERT INTO "caselist_scrape_state" ("key", "value") VALUES (${key}, ${value})
        ON CONFLICT ("key") DO UPDATE SET "value" = excluded."value"`,
  )
}

async function deleteState(db: Database, key: string): Promise<void> {
  await db.run(sql`DELETE FROM "caselist_scrape_state" WHERE "key" = ${key}`)
}

async function readJson<T>(db: Database, key: string): Promise<T | null> {
  const raw = await readState(db, key)
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

/** Whether an admin paused the hourly job. */
export async function isRankedScrapePaused(db: Database): Promise<boolean> {
  await ensureScrapeStateTables(db)
  return (await readState(db, "paused")) === "1"
}

/** Pauses or resumes the hourly job. */
export async function setRankedScrapePaused(db: Database, paused: boolean): Promise<void> {
  await ensureScrapeStateTables(db)
  await writeState(db, "paused", paused ? "1" : "0")
}

/**
 * Takes the run lock unless a live one exists. One conditional upsert, so two
 * runs starting together cannot both win.
 */
export async function acquireScrapeLock(db: Database, owner: string, nowMs: number, ttlMs = LOCK_TTL_MS): Promise<boolean> {
  await ensureScrapeStateTables(db)
  const value = JSON.stringify({ owner, expiresAt: nowMs + ttlMs })
  const rows = (await db.all(
    sql`INSERT INTO "caselist_scrape_state" ("key", "value") VALUES ('lock', ${value})
        ON CONFLICT ("key") DO UPDATE SET "value" = excluded."value"
        WHERE COALESCE(CAST(json_extract("caselist_scrape_state"."value", '$.expiresAt') AS INTEGER), 0) <= ${nowMs}
        RETURNING "key"`,
  )) as unknown[]
  return rows.length > 0
}

/** Releases the lock if `owner` still holds it. */
export async function releaseScrapeLock(db: Database, owner: string): Promise<void> {
  await db.run(
    sql`DELETE FROM "caselist_scrape_state" WHERE "key" = 'lock' AND json_extract("value", '$.owner') = ${owner}`,
  )
}

// ── Cooldown ─────────────────────────────────────────────────────────────────

/** Lookup keys of teams left out of the queue until their cooldown ends. */
export async function coolingTeamKeys(db: Database, nowSeconds: number): Promise<Set<string>> {
  await ensureScrapeStateTables(db)
  const rows = (await db.all(
    sql`SELECT "lookup_key" FROM "caselist_scrape_skips" WHERE "retry_after" > ${nowSeconds}`,
  )) as { lookup_key: string }[]
  return new Set(rows.map((row) => row.lookup_key))
}

async function recordSkip(db: Database, team: RankedScrapeTeam, reason: string, retryAfter: number): Promise<void> {
  await db.run(
    sql`INSERT INTO "caselist_scrape_skips" ("lookup_key", "reason", "retry_after")
        VALUES (${teamLookupKey(team.dataset, team.school, team.team)}, ${reason}, ${retryAfter})
        ON CONFLICT ("lookup_key") DO UPDATE SET "reason" = excluded."reason", "retry_after" = excluded."retry_after"`,
  )
}

// ── Status ───────────────────────────────────────────────────────────────────

/** Why a run ended. */
export type ScrapeStopReason =
  | "queue-empty"
  | "team-cap"
  | "out-of-time"
  | "rate-limited"
  | "paused"
  | "login-refused"
  | "failing"

/** What the last run did, as shown on the admin card. */
export interface ScrapeRunSummary {
  /** Unix seconds. */
  startedAt: number
  finishedAt: number
  /** Teams finished, including ones with no page this season. */
  teamsProcessed: number
  /** Of those, how many had an openCaselist page this season. */
  teamsWithPages: number
  opponentPagesFound: number
  docsStored: number
  docsFailed: number
  teamsFailed: number
  /** Ranked teams still unsaved when the run ended (not counting teams on cooldown). */
  remaining: number
  stopReason: ScrapeStopReason
  error?: string
}

/** The team a run stopped inside, to finish first next time. */
interface InFlight {
  team: RankedScrapeTeam
  phase: "pages" | "opponents" | "files"
  pageIds: string[]
  opponentPageIds: string[]
  attemptedRoundIds: number[]
}

/** The admin card's view of the job. */
export interface RankedScrapeStatus {
  cron: string
  teamsPerRun: number
  paused: boolean
  /** A run holds the lock right now. */
  running: boolean
  lastRun: ScrapeRunSummary | null
  /** The team a stopped run will finish first. */
  inFlight: { dataset: string; school: string; team: string; rank: number } | null
}

export async function getRankedScrapeStatus(db: Database, nowMs = Date.now()): Promise<RankedScrapeStatus> {
  await ensureScrapeStateTables(db)
  const lock = await readJson<{ expiresAt?: number }>(db, "lock")
  const inFlight = await readJson<InFlight>(db, "in-flight")
  return {
    cron: RANKED_SCRAPE_CRON,
    teamsPerRun: TEAMS_PER_RUN,
    paused: (await readState(db, "paused")) === "1",
    running: Boolean(lock && Number(lock.expiresAt) > nowMs),
    lastRun: await readJson<ScrapeRunSummary>(db, "last-run"),
    inFlight: inFlight ? { ...inFlight.team } : null,
  }
}

// ── The run ──────────────────────────────────────────────────────────────────

export interface RankedScrapeOptions {
  db: Database
  client: CaselistClient
  bucket: CaselistFileBucket
  /** Unpaused-run label recorded as the lock owner; defaults to a random id. */
  owner?: string
  teamsPerRun?: number
  timeBudgetMs?: number
  fileGapMs?: number
  rateLimitWaitMs?: number
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  /** Overrides the queue read (tests). Defaults to the rankings queue minus teams on cooldown. */
  loadQueue?: () => Promise<RankedScrapeTeam[]>
  /** Overrides the rankings' school names (tests). */
  schoolNames?: (dataset: string) => Promise<string[]>
}

/** A run that did not start because another holds the lock or the job is paused. */
export interface SkippedScrapeRun {
  skipped: "locked" | "paused"
}

class StopRun extends Error {
  constructor(
    readonly reason: ScrapeStopReason,
    detail?: string,
  ) {
    super(detail ?? reason)
  }
}

/** The rankings-backed queue, loaded on first use so tests that inject their own never import the rankings data. */
const loadQueueModule = () => import("./ranked-scrape-queue")

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const teamLabel = (team: RankedScrapeTeam) => `#${team.rank} ${team.dataset} ${team.school} ${team.team}`

/**
 * Runs one pass: finishes the team a previous run stopped inside, then works
 * down the queue until the time budget, the team cap, a rate-limit that will
 * not clear, or the end of the queue.
 */
export async function runRankedScrape(options: RankedScrapeOptions): Promise<ScrapeRunSummary | SkippedScrapeRun> {
  const { db, client, bucket } = options
  const now = options.now ?? Date.now
  const sleep = options.sleep ?? realSleep
  const owner = options.owner ?? crypto.randomUUID()
  const budgetMs = options.timeBudgetMs ?? RUN_BUDGET_MS
  const teamCap = options.teamsPerRun ?? TEAMS_PER_RUN
  const fileGapMs = options.fileGapMs ?? FILE_GAP_MS
  const rateLimitWaitMs = options.rateLimitWaitMs ?? RATE_LIMIT_WAIT_MS
  const startedMs = now()
  const deadline = startedMs + budgetMs

  await ensureCaselistTeamTables(db)
  await ensureScrapeStateTables(db)
  if (await isRankedScrapePaused(db)) return { skipped: "paused" }
  if (!(await acquireScrapeLock(db, owner, startedMs))) return { skipped: "locked" }

  const summary: ScrapeRunSummary = {
    startedAt: Math.floor(startedMs / 1000),
    finishedAt: 0,
    teamsProcessed: 0,
    teamsWithPages: 0,
    opponentPagesFound: 0,
    docsStored: 0,
    docsFailed: 0,
    teamsFailed: 0,
    remaining: 0,
    stopReason: "queue-empty",
  }
  let lastDownloadAt = 0
  const schoolNames = new Map<string, Promise<string[]>>()

  const outOfTime = (extraMs = 0) => now() + extraMs >= deadline

  /** Runs `step`, waiting out one 429 from openCaselist; a second one ends the run. */
  const paced = async <T>(step: () => Promise<T>): Promise<T> => {
    try {
      return await step()
    } catch (error) {
      if (!(error instanceof CaselistApiError) || error.status !== 429) throw error
      if (outOfTime(rateLimitWaitMs)) throw new StopRun("out-of-time")
      await sleep(rateLimitWaitMs)
      lastDownloadAt = now()
      try {
        return await step()
      } catch (again) {
        if (again instanceof CaselistApiError && again.status === 429) throw new StopRun("rate-limited")
        throw again
      }
    }
  }

  const downloadFile = async (path: string): Promise<boolean> => {
    const wait = lastDownloadAt ? Math.max(0, lastDownloadAt + fileGapMs - now()) : 0
    if (outOfTime(wait + fileGapMs)) throw new StopRun("out-of-time")
    if (wait > 0) await sleep(wait)
    lastDownloadAt = now()
    try {
      await paced(() => syncTeamFile(db, bucket, client, path))
      summary.docsStored += 1
      return true
    } catch (error) {
      if (error instanceof StopRun || (error instanceof CaselistApiError && error.status === 401)) throw error
      summary.docsFailed += 1
      console.warn(`[ranked-caselist-scrape] ${path} failed: ${describeError(error)}`)
      return false
    }
  }

  /** Works one team through its pages, opponents and files, saving progress between steps. */
  const processTeam = async (team: RankedScrapeTeam, resume: InFlight | null): Promise<void> => {
    let state: InFlight = resume ?? { team, phase: "pages", pageIds: [], opponentPageIds: [], attemptedRoundIds: [] }
    const save = () => writeState(db, "in-flight", JSON.stringify(state))
    if (!resume) await save()

    if (state.phase === "pages") {
      const result = await paced(() =>
        syncTeamPages(db, client, { dataset: team.dataset, school: team.school, team: team.team }, ACTOR, { maxSeasons: 1 }),
      )
      if (result.pages.length === 0) {
        await recordSkip(db, team, "no-page", Math.floor(now() / 1000) + NO_PAGE_RETRY_SECONDS)
        await deleteState(db, "in-flight")
        summary.teamsProcessed += 1
        return
      }
      state = { ...state, phase: "opponents", pageIds: result.pages.map((page) => page.id) }
      await save()
    }

    if (state.phase === "opponents") {
      const attempted = new Set(state.attemptedRoundIds)
      const todo = (await planOpponentSync(db, state.pageIds)).filter((id) => !attempted.has(id))
      if (todo.length > 0) {
        let names = schoolNames.get(team.dataset)
        if (!names) {
          names = (options.schoolNames ?? (async (dataset) => (await loadQueueModule()).rankedSchoolNames(dataset)))(team.dataset)
          schoolNames.set(team.dataset, names)
        }
        const rankedSchools = await names
        for (let index = 0; index < todo.length; index += MAX_OPPONENT_BATCH) {
          if (outOfTime()) throw new StopRun("out-of-time")
          const batch = todo.slice(index, index + MAX_OPPONENT_BATCH)
          const result = await paced(() => syncOpponentRounds(db, client, batch, ACTOR, { rankedSchools }))
          const known = new Set([...state.pageIds, ...state.opponentPageIds])
          const found = [...new Set(result.results.map((round) => round.pageId).filter((id): id is string => Boolean(id)))]
          const added = found.filter((id) => !known.has(id))
          summary.opponentPagesFound += result.results.filter((round) => round.status === "saved").length
          state = {
            ...state,
            attemptedRoundIds: [...state.attemptedRoundIds, ...batch],
            opponentPageIds: [...state.opponentPageIds, ...added],
          }
          await save()
        }
      }
      state = { ...state, phase: "files" }
      await save()
    }

    const paths = await pendingFiles(db, [...state.pageIds, ...state.opponentPageIds])
    for (const path of paths) await downloadFile(path)

    await deleteState(db, "in-flight")
    summary.teamsProcessed += 1
    summary.teamsWithPages += 1
  }

  let consecutiveFailures = 0
  /** Runs a team, turning an error into a cooldown for that team. Run-ending errors propagate. */
  const attempt = async (team: RankedScrapeTeam, resume: InFlight | null) => {
    try {
      await processTeam(team, resume)
      consecutiveFailures = 0
    } catch (error) {
      if (error instanceof StopRun) throw error
      if (error instanceof CaselistApiError && error.status === 401) throw new StopRun("login-refused", error.message)
      summary.teamsFailed += 1
      consecutiveFailures += 1
      console.error(`[ranked-caselist-scrape] ${teamLabel(team)} failed: ${describeError(error)}`)
      await recordSkip(db, team, `error: ${describeError(error)}`.slice(0, 200), Math.floor(now() / 1000) + ERROR_RETRY_SECONDS)
      await deleteState(db, "in-flight")
      if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) throw new StopRun("failing", describeError(error))
    }
  }

  let queue: RankedScrapeTeam[] = []
  let taken = 0
  try {
    const resume = await readJson<InFlight>(db, "in-flight")
    queue = options.loadQueue
      ? await options.loadQueue()
      : (await (await loadQueueModule()).loadRankedScrapeQueue(db, await coolingTeamKeys(db, Math.floor(now() / 1000)))).teams
    if (resume?.team) {
      // Saved already, so normally out of the queue; not if it stopped before its page was saved.
      const key = teamLookupKey(resume.team.dataset, resume.team.school, resume.team.team)
      queue = queue.filter((team) => teamLookupKey(team.dataset, team.school, team.team) !== key)
      if (outOfTime()) throw new StopRun("out-of-time")
      await attempt(resume.team, resume)
    }

    for (const team of queue) {
      if (taken >= teamCap) throw new StopRun("team-cap")
      if (outOfTime()) throw new StopRun("out-of-time")
      if (await isRankedScrapePaused(db)) throw new StopRun("paused")
      taken += 1
      await attempt(team, null)
    }
  } catch (error) {
    if (error instanceof StopRun) {
      summary.stopReason = error.reason
      if (error.message !== error.reason) summary.error = error.message
    } else {
      summary.stopReason = "failing"
      summary.error = describeError(error)
      console.error("[ranked-caselist-scrape] run failed:", summary.error)
    }
  }
  // A team stopped inside is finished first next run, so it is not counted as waiting.
  summary.remaining = Math.max(0, queue.length - taken)
  summary.finishedAt = Math.floor(now() / 1000)
  try {
    await writeState(db, "last-run", JSON.stringify(summary))
  } finally {
    await releaseScrapeLock(db, owner)
  }
  return summary
}

/** The cron entry point: the live client and bucket, with the result logged. */
export async function runHourlyRankedScrape(): Promise<ScrapeRunSummary | SkippedScrapeRun | null> {
  const db = await getCorpusDBFromContext()
  const client = await openCaselistClient()
  if (!client) {
    console.warn(
      "[ranked-caselist-scrape] skipped: openCaselist is not configured (save a login under Admin → Service logins, or set OPENCASELIST_API_KEY).",
    )
    return null
  }
  const bucket = getCardTextBucket() as unknown as CaselistFileBucket | null
  if (!bucket) {
    console.warn("[ranked-caselist-scrape] skipped: no R2 bucket bound as CARD_TEXT.")
    return null
  }
  const result = await runRankedScrape({ db, client, bucket })
  if ("skipped" in result) {
    console.log(`[ranked-caselist-scrape] skipped: ${result.skipped === "locked" ? "another run is still going" : "paused from the admin card"}.`)
  } else {
    console.log(
      `[ranked-caselist-scrape] ${result.teamsProcessed} teams processed (${result.teamsWithPages} with pages, ` +
        `${result.opponentPagesFound} opponent pages found, ${result.docsStored} docs stored, ${result.docsFailed} failed, ` +
        `${result.teamsFailed} teams errored); ${result.remaining} teams left; stopped: ${result.stopReason}` +
        `${result.error ? ` (${result.error})` : ""}.`,
    )
  }
  return result
}
