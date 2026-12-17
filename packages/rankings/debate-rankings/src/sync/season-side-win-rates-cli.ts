/**
 * @fileoverview CLI: fill Aff/Neg/Elim win rates for prior seasons' top 100
 * teams from Tabroom ballots (and the rankings submodule's archived exports).
 *
 *   bun run sync-side-win-rates -- --format college --season 2026
 *   bun run sync-side-win-rates -- --format college --season 2026 --upstream-only
 *   TABROOM_API_KEY=<token> bun run sync-side-win-rates -- --format college --season 2025
 *
 * Writes `data/season-side-win-rates/<format>/<season>.json`. Past-season
 * leaderboard loads merge those rates in (`loadRankingDataset`). Without
 * `TABROOM_API_KEY`, most past Tabroom tournaments are login-walled; use
 * `--upstream-only` for seasons kept in the submodule's git history (College
 * Policy 2025-26 = season year 2026).
 *
 * Ambiguous Tabroom entry → ranking matches that heuristics cannot resolve
 * are listed under `.cache/side-win-rates/unmatched-<format>-<season>.json`
 * for optional LLM / human review; rates are never invented for unmatched
 * teams.
 * @module sync/season-side-win-rates-cli
 */

import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"
import {
  HEAD_TO_HEAD_FORMAT_LABELS,
  headToHeadSeasonLabel,
  headToHeadSeasonYears,
  type HeadToHeadFormat,
} from "../leaderboard/network/headToHeadSeasons"
import type { TournamentCsvs } from "../leaderboard/network/headToHeadNetwork"
import { currentSeasonYear } from "../leaderboard/leaderboardUtils"
import npdlRankings from "../../data/npdl-rankings.json"
import { matchEntryCodes, parliTeamId } from "../leaderboard/network/parliEntryCodes"
import {
  extinctionMatcher,
  extinctionSeasonRanking,
  npdlMatcher,
  readTournament,
  seasonTournaments,
  TabroomClient,
  TabroomSessionError,
  UPSTREAM_HISTORY,
  upstreamTournamentRead,
  type CachedResponse,
  type ParliCodeMatching,
  type ResponseCache,
  type TeamMatcher,
  type TournamentRead,
} from "./head-to-head-history"
import { getTabroomCookie } from "./sync-rankings-ndca"
import type { NpdlSeasonRankings } from "./sync-npdl-rankings"
import {
  computeSeasonSideWinRates,
  SIDE_WIN_RATE_FORMATS,
  SIDE_WIN_RATE_TEAM_LIMIT,
  withSeasonMeta,
  type SeasonSideWinRatesFile,
} from "./season-side-win-rates"

const { values } = parseArgs({
  options: {
    format: { type: "string", multiple: true },
    season: { type: "string", multiple: true },
    delay: { type: "string", default: "500" },
    "max-tournaments": { type: "string" },
    "upstream-only": { type: "boolean", default: false },
    "team-limit": { type: "string", default: String(SIDE_WIN_RATE_TEAM_LIMIT) },
  },
})

const PACKAGE = join(dirname(fileURLToPath(import.meta.url)), "../..")
const DATA = join(PACKAGE, "data/season-side-win-rates")
const CACHE = join(PACKAGE, ".cache/side-win-rates")
const SUBMODULE = join(PACKAGE, "../debate-rankings-sync-data")

const formats = (values.format ?? ["college"]) as HeadToHeadFormat[]
const unknown = formats.filter((f) => !SIDE_WIN_RATE_FORMATS.includes(f))
if (unknown.length) {
  console.error(`unknown format(s): ${unknown.join(", ")}; use ${SIDE_WIN_RATE_FORMATS.join(", ")}`)
  process.exit(1)
}

/** Prior seasons only (current season still comes from the BT CSVs). */
const current = currentSeasonYear()
const seasons = values.season
  ? values.season.map(Number)
  : headToHeadSeasonYears(current).slice(1)
const maxTournaments = values["max-tournaments"] ? Number(values["max-tournaments"]) : Infinity
const teamLimit = Number(values["team-limit"] ?? SIDE_WIN_RATE_TEAM_LIMIT)

const fileCache: ResponseCache = {
  async get(key) {
    const path = join(CACHE, "http", `${createHash("sha1").update(key).digest("hex")}.json`)
    return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as CachedResponse) : null
  },
  async set(key, value) {
    mkdirSync(join(CACHE, "http"), { recursive: true })
    writeFileSync(join(CACHE, "http", `${createHash("sha1").update(key).digest("hex")}.json`), JSON.stringify(value))
  },
}

const cookie = getTabroomCookie()
const client = new TabroomClient({ cookie: cookie || undefined, delayMs: Number(values.delay), cache: fileCache })
console.log(
  cookie
    ? "TABROOM_API_KEY set: reading every round's ballots from Tabroom's API"
    : "no TABROOM_API_KEY: public Tabroom pages only (most past tournaments need a login; prefer --upstream-only for seasons in the submodule history)",
)

const git = (...args: string[]) =>
  execFileSync("git", ["-C", SUBMODULE, ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 })

/** A past season's tournament folders from the submodule's history. */
function upstreamSeason(season: number, format: HeadToHeadFormat): TournamentCsvs[] {
  const history = UPSTREAM_HISTORY[season]
  const dir = history?.dirs[format]
  if (!history || !dir) return []
  try {
    git("cat-file", "-e", `${history.commit}^{commit}`)
  } catch {
    console.warn(
      `  ! upstream history ${history.commit.slice(0, 7)} is not in ${SUBMODULE}; run git submodule update --init packages/rankings/debate-rankings-sync-data`,
    )
    return []
  }
  const folders = new Map<string, TournamentCsvs>()
  for (const path of git("ls-tree", "-r", "--name-only", history.commit, `tournaments/${dir}/`).split("\n").filter(Boolean)) {
    const [, , slug, file] = path.split("/")
    if (!slug || !file?.endsWith(".csv")) continue
    const folder = folders.get(slug) ?? { slug, entries: "", rounds: [] }
    const text = git("show", `${history.commit}:${path}`)
    if (file === "entries.csv") folder.entries = text
    else folder.rounds.push({ file, text })
    folders.set(slug, folder)
  }
  return [...folders.values()].filter((f) => f.entries)
}

const parliCodes: ParliCodeMatching = { matchEntryCodes, parliTeamId }

/** The season's ranking, or `null` when its source has none. */
async function seasonMatcher(format: HeadToHeadFormat, season: number): Promise<TeamMatcher | null> {
  if (format === "parli") {
    const table = (npdlRankings as unknown as Record<string, NpdlSeasonRankings>)[headToHeadSeasonLabel(season)]
    return table?.teams.length ? npdlMatcher(table.teams, parliCodes) : null
  }
  const entries = await extinctionSeasonRanking(client, format, season)
  return entries.length ? extinctionMatcher(entries) : null
}

const summary: string[] = []

for (const format of formats) {
  for (const season of seasons) {
    const label = `${HEAD_TO_HEAD_FORMAT_LABELS[format]} ${headToHeadSeasonLabel(season)}`
    if (season >= current && format !== "parli") {
      console.log(`${label}: current/future season — side rates come from the BT CSVs; skipped`)
      summary.push(`${label}: skipped (current season)`)
      continue
    }
    try {
      const matcher = await seasonMatcher(format, season)
      if (!matcher) {
        console.log(`${label}: no ranking; skipped`)
        summary.push(`${label}: no ranking`)
        continue
      }
      const reads: TournamentRead[] = []
      const sources: string[] = []
      const upstream = upstreamSeason(season, format)
      if (upstream.length) {
        reads.push(...upstream.map((t) => upstreamTournamentRead(t, format === "ld")))
        sources.push("debate-rankings Tabroom exports (ballots)")
        console.log(`${label}: ${upstream.length} tournaments from the rankings submodule's history`)
      }
      let listed = 0
      if (!values["upstream-only"]) {
        const tournaments = (await seasonTournaments(client, format, season)).slice(0, maxTournaments)
        listed = tournaments.length
        console.log(`${label}: ${tournaments.length} Tabroom tournaments`)
        let tabroomOk = 0
        for (const ref of tournaments) {
          try {
            const read = await readTournament(client, format, ref)
            reads.push(read)
            if (read.status === "ok") tabroomOk++
            const pairings = read.rounds.reduce((n, r) => n + r.pairings.length, 0)
            console.log(
              `  ${read.status === "ok" ? "+" : "-"} ${ref.name} (${ref.id}): ${read.status}${pairings ? `, ${pairings} pairings` : ""}`,
            )
          } catch (err) {
            if (err instanceof TabroomSessionError) throw err
            reads.push({ ref, status: "empty", results: "public", rounds: [] })
            console.log(`  ! ${ref.name} (${ref.id}): ${(err as Error).message}`)
          }
        }
        if (tabroomOk) sources.push(client.signedIn ? "Tabroom API (ballots)" : "Tabroom public pairings")
      } else if (!upstream.length) {
        console.log(`${label}: --upstream-only but no submodule history for this season; skipped`)
        summary.push(`${label}: no upstream history`)
        continue
      }

      const computed = computeSeasonSideWinRates(matcher, reads, {
        fetchedAt: new Date().toISOString(),
        sources,
        tournamentsListed: listed + upstream.length,
        teamLimit,
      })
      const file: SeasonSideWinRatesFile = withSeasonMeta(computed, format, season)
      const path = join(DATA, format, `${season}.json`)
      const old: SeasonSideWinRatesFile | null = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null
      if (!file.teams.length) {
        if (old?.teams.length) {
          console.log(`${label}: no rates found; keeping the existing file (${old.teams.length} teams)`)
          summary.push(`${label}: kept existing (${old.teams.length} teams)`)
        } else {
          console.log(`${label}: no ballot-backed rates (need TABROOM_API_KEY for login-walled seasons); not writing`)
          summary.push(`${label}: no rates (not written)`)
        }
        continue
      }
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, `${JSON.stringify(file)}\n`)

      const review = {
        format,
        season,
        note: "Entry codes that never matched a ranked team during aggregation. Optional LLM / human review — do not invent win rates.",
        unmatchedCodes: file.coverage.unmatchedCodes,
      }
      mkdirSync(CACHE, { recursive: true })
      writeFileSync(join(CACHE, `unmatched-${format}-${season}.json`), `${JSON.stringify(review, null, 2)}\n`)

      const c = file.coverage
      const line = `${label}: ${file.teams.length}/${teamLimit} teams with rates (${c.synced} tournaments read, ${c.loginRequired} login-required, ${c.empty} empty, ${c.pairingsRead} pairings read, ${c.unmatchedCodes} unmatched codes)`
      console.log(line)
      if (file.teams[0]) {
        const t = file.teams[0]
        console.log(
          `  #1 ${t.school} ${t.name}: Aff ${t.affWinRate ?? "—"} / Neg ${t.negWinRate ?? "—"} / AffElim ${t.affElimWinRate ?? "—"} / NegElim ${t.negElimWinRate ?? "—"} (${t.matches} matches)`,
        )
      }
      summary.push(line)
    } catch (err) {
      if (err instanceof TabroomSessionError) {
        console.error(err.message)
        process.exit(1)
      }
      console.error(`${label}: failed — ${(err as Error).message}`)
      summary.push(`${label}: failed — ${(err as Error).message}`)
    }
  }
}

console.log(`\n${client.networkRequests} network requests\n${summary.join("\n")}`)
