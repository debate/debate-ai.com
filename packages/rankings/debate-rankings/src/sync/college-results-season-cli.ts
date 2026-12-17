/**
 * @fileoverview CLI: scrape College Debate Results for the top 500 college
 * policy teams across the last 15 prior seasons — every decided round and
 * opponent, with Aff/Neg and Aff Elim / Neg Elim wins.
 *
 *   bun run sync-college-results-seasons
 *   bun run sync-college-results-seasons -- --season 2026 --team-limit 500
 *   bun run sync-college-results-seasons -- --season 2025 --max-tournaments 3
 *
 * Writes:
 * - `data/college-results-records/<season>.json` — records + who they debated
 * - `data/season-side-win-rates/college/<season>.json` — Aff/Neg/Elim rates
 *   (same shape the leaderboard already merges)
 *
 * No `TABROOM_API_KEY` required (College Debate Results is public). Ranking
 * uses Extinction.GG Elo when the season is covered (2015-16 on); older
 * seasons rank by win totals from the scraped rounds.
 * @module sync/college-results-season-cli
 */

import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"
import { currentSeasonYear } from "../leaderboard/leaderboardUtils"
import { buildCollegeResultsRecords, sideWinRatesFromRecords } from "./college-results-records"
import { collegeResultsSeasonMatcher } from "./college-results-ranking"
import {
  COLLEGE_RESULTS_PRIOR_SEASONS,
  COLLEGE_RESULTS_TEAM_LIMIT,
  collegeResultsPriorSeasons,
  collegeResultsSeasonLabel,
  defaultCollegeResultsClient,
  readCollegeResultsSeason,
} from "./college-results-rounds"

const { values } = parseArgs({
  options: {
    season: { type: "string", multiple: true },
    "team-limit": { type: "string", default: String(COLLEGE_RESULTS_TEAM_LIMIT) },
    "prior-seasons": { type: "string", default: String(COLLEGE_RESULTS_PRIOR_SEASONS) },
    "max-tournaments": { type: "string" },
    delay: { type: "string", default: "120" },
  },
})

const PACKAGE = join(dirname(fileURLToPath(import.meta.url)), "../..")
const RECORDS = join(PACKAGE, "data/college-results-records")
const SIDE_RATES = join(PACKAGE, "data/season-side-win-rates/college")
const CACHE = join(PACKAGE, ".cache/college-results-seasons")

const teamLimit = Number(values["team-limit"] ?? COLLEGE_RESULTS_TEAM_LIMIT)
const priorCount = Number(values["prior-seasons"] ?? COLLEGE_RESULTS_PRIOR_SEASONS)
const current = currentSeasonYear()
const seasons = values.season
  ? values.season.map(Number)
  : collegeResultsPriorSeasons(current, priorCount)
const maxTournaments = values["max-tournaments"] ? Number(values["max-tournaments"]) : undefined
const delayMs = Number(values.delay ?? 120)

if (!Number.isInteger(teamLimit) || teamLimit < 1 || teamLimit > 500) {
  console.error("--team-limit must be an integer from 1 to 500")
  process.exit(1)
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Cached College Debate Results GETs so an interrupted run resumes. */
function cachedClient() {
  const base = defaultCollegeResultsClient()
  const memory = new Map<string, unknown>()
  mkdirSync(CACHE, { recursive: true })
  return async <T>(path: string): Promise<T> => {
    if (memory.has(path)) return memory.get(path) as T
    const file = join(CACHE, `${Buffer.from(path).toString("base64url")}.json`)
    if (existsSync(file)) {
      const { readFileSync } = await import("node:fs")
      const body = JSON.parse(readFileSync(file, "utf8")) as T
      memory.set(path, body)
      return body
    }
    if (delayMs > 0) await sleep(delayMs)
    const body = await base<T>(path)
    writeFileSync(file, `${JSON.stringify(body)}\n`)
    memory.set(path, body)
    return body
  }
}

const getJson = cachedClient()
const summary: string[] = []

console.log(
  `College Debate Results sync: ${seasons.length} season(s), top ${teamLimit}, delay ${delayMs}ms` +
    (maxTournaments ? `, max ${maxTournaments} tournaments/season` : ""),
)

for (const season of seasons) {
  const label = collegeResultsSeasonLabel(season)
  try {
    console.log(`\n${label}: listing tournaments…`)
    const { seasonLabel, tournaments, reads } = await readCollegeResultsSeason(getJson, season, {
      maxTournaments,
      onTournament(read, index, total) {
        const pairings = read.rounds.reduce((n, r) => n + r.pairings.length, 0)
        console.log(
          `  ${read.status === "ok" ? "+" : "-"} [${index + 1}/${total}] ${read.ref.name} (${read.ref.id}): ${read.status}${pairings ? `, ${pairings} pairings` : ""}`,
        )
      },
    })
    console.log(`${label}: ${tournaments.length} tournaments read`)

    const ranked = await collegeResultsSeasonMatcher(season, reads, teamLimit)
    if (!ranked) {
      console.log(`${label}: no ranking source; skipped`)
      summary.push(`${label}: no ranking`)
      continue
    }
    console.log(`${label}: ranked ${ranked.entryCount} teams by ${ranked.rankedBy}`)

    const records = buildCollegeResultsRecords(ranked.matcher, reads, {
      season,
      seasonLabel,
      fetchedAt: new Date().toISOString(),
      sources: ["College Debate Results API"],
      tournamentsListed: tournaments.length,
      teamLimit,
    })
    mkdirSync(RECORDS, { recursive: true })
    const recordsPath = join(RECORDS, `${season}.json`)
    writeFileSync(recordsPath, `${JSON.stringify(records)}\n`)

    const sideRates = sideWinRatesFromRecords(records)
    mkdirSync(SIDE_RATES, { recursive: true })
    writeFileSync(join(SIDE_RATES, `${season}.json`), `${JSON.stringify(sideRates)}\n`)

    const c = records.coverage
    const line = `${label}: ${c.teamsWithRates}/${teamLimit} teams with rates (${c.synced} tournaments, ${c.pairingsRead} pairings, ${records.pairings.length} kept records, ${c.unmatchedCodes} unmatched codes) → ${recordsPath}`
    console.log(line)
    if (records.stats[0]) {
      const s = records.stats[0]
      const [school, name] = records.teams[s.team]
      console.log(
        `  #1 ${school} ${name}: Aff ${s.affWinRate ?? "—"} / Neg ${s.negWinRate ?? "—"} / AffElim ${s.affElimWinRate ?? "—"} / NegElim ${s.negElimWinRate ?? "—"} (${s.matches} matches)`,
      )
    }
    summary.push(line)
  } catch (err) {
    console.error(`${label}: failed — ${(err as Error).message}`)
    summary.push(`${label}: failed — ${(err as Error).message}`)
  }
}

console.log(`\n${summary.join("\n")}`)
