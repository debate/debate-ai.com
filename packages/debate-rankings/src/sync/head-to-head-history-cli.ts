/**
 * @fileoverview CLI: sync the "Who debated whom" history, the ten seasons
 * before the current one for each major format, into
 * `data/head-to-head/<format>/<season>.json` and its `index.json`.
 *
 *   bun run sync-h2h-history
 *   bun run sync-h2h-history -- --format pf --season 2024 --season 2025
 *   TABROOM_API_KEY=<token> bun run sync-h2h-history
 *
 * Without `TABROOM_API_KEY` only public pages are read: Tabroom shows most
 * past tournaments' pairings only to a signed-in session, so those count as
 * login-required, and public rounds have no winners beyond elimination
 * rounds inferred from who advanced. With the key (the `TabroomToken` cookie
 * of a signed-in browser) every round's ballots are read from Tabroom's API.
 * 2025-26 PF, LD and College Policy also come from the rankings submodule's
 * git history (with ballots); that needs the submodule checked out with its
 * full history (`git submodule update --init packages/debate-rankings-sync-data`).
 *
 * Raw responses are cached under `packages/debate-rankings/.cache/h2h-tabroom/`
 * (git-ignored), so an interrupted run resumes without refetching; delete the
 * folder to refetch. A season whose new sync finds no pairings keeps the
 * pairings of the file it would replace.
 * @module sync/head-to-head-history-cli
 */

import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"
import npdlRankings from "../../data/npdl-rankings.json"
import {
  HEAD_TO_HEAD_FORMATS,
  headToHeadSeasonLabel,
  headToHeadSeasonYears,
  type HeadToHeadFormat,
  type HeadToHeadSeasonFile,
  type HeadToHeadSeasonIndex,
} from "../leaderboard/network/headToHeadSeasons"
import type { TournamentCsvs } from "../leaderboard/network/headToHeadNetwork"
import { currentSeasonYear } from "../leaderboard/leaderboardUtils"
import {
  buildSeasonFile,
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
import type { NpdlSeasonRankings } from "./sync-npdl-rankings"
import { getTabroomCookie } from "./sync-rankings-ndca"

const { values } = parseArgs({
  options: {
    format: { type: "string", multiple: true },
    season: { type: "string", multiple: true },
    delay: { type: "string", default: "500" },
    "max-tournaments": { type: "string" },
    "upstream-only": { type: "boolean", default: false },
  },
})

const PACKAGE = join(dirname(fileURLToPath(import.meta.url)), "../..")
const DATA = join(PACKAGE, "data/head-to-head")
const CACHE = join(PACKAGE, ".cache/h2h-tabroom")
const SUBMODULE = join(PACKAGE, "../debate-rankings-sync-data")

const formats = (values.format ?? HEAD_TO_HEAD_FORMATS) as HeadToHeadFormat[]
const unknown = formats.filter((f) => !HEAD_TO_HEAD_FORMATS.includes(f))
if (unknown.length) {
  console.error(`unknown format(s): ${unknown.join(", ")}; use ${HEAD_TO_HEAD_FORMATS.join(", ")}`)
  process.exit(1)
}
const seasons = values.season ? values.season.map(Number) : headToHeadSeasonYears(currentSeasonYear()).slice(1)
const maxTournaments = values["max-tournaments"] ? Number(values["max-tournaments"]) : Infinity

/** Raw responses as one JSON file per request, named by a hash of the request. */
const fileCache: ResponseCache = {
  async get(key) {
    const path = join(CACHE, `${createHash("sha1").update(key).digest("hex")}.json`)
    return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as CachedResponse) : null
  },
  async set(key, value) {
    mkdirSync(CACHE, { recursive: true })
    writeFileSync(join(CACHE, `${createHash("sha1").update(key).digest("hex")}.json`), JSON.stringify(value))
  },
}

const cookie = getTabroomCookie()
const client = new TabroomClient({ cookie: cookie || undefined, delayMs: Number(values.delay), cache: fileCache })
console.log(
  cookie
    ? "TABROOM_API_KEY set: reading every round's ballots from Tabroom's API"
    : "no TABROOM_API_KEY: public Tabroom pages only (most past tournaments need a login; prelim results are unknown)",
)

const git = (...args: string[]) => execFileSync("git", ["-C", SUBMODULE, ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 })

/** A past season's tournament folders from the submodule's history, or `[]` when the history is not checked out. */
function upstreamSeason(season: number, format: HeadToHeadFormat): TournamentCsvs[] {
  const history = UPSTREAM_HISTORY[season]
  const dir = history?.dirs[format]
  if (!history || !dir) return []
  try {
    git("cat-file", "-e", `${history.commit}^{commit}`)
  } catch {
    console.warn(`  ! upstream history ${history.commit.slice(0, 7)} is not in ${SUBMODULE}; run git submodule update --init (full history)`)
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

// Bun 1.4 fails to resolve `./parliRecordSheets` beside `ParliRecordSheets.tsx` (same name, other case and
// extension) without the extension, which `tsc` does not allow in a static import.
const parliRecordSheetsPath = "../leaderboard/network/parliRecordSheets.ts"
const parliCodes = (await import(parliRecordSheetsPath)) as ParliCodeMatching

/** The season's ranking, or `null` when its source has none. */
async function seasonMatcher(format: HeadToHeadFormat, season: number): Promise<TeamMatcher | null> {
  if (format === "parli") {
    const table = (npdlRankings as unknown as Record<string, NpdlSeasonRankings>)[headToHeadSeasonLabel(season)]
    return table?.teams.length ? npdlMatcher(table.teams, parliCodes) : null
  }
  const entries = await extinctionSeasonRanking(client, format, season)
  return entries.length ? extinctionMatcher(entries) : null
}

const indexPath = join(DATA, "index.json")
const index: HeadToHeadSeasonIndex = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, "utf8")) : {}
const summary: string[] = []

for (const format of formats) {
  for (const season of seasons) {
    const label = `${format} ${headToHeadSeasonLabel(season)}`
    try {
      const matcher = await seasonMatcher(format, season)
      if (!matcher) {
        console.log(`${label}: no ranking for the season; skipped`)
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
            console.log(`  ${read.status === "ok" ? "+" : "-"} ${ref.name} (${ref.id}): ${read.status}${pairings ? `, ${pairings} pairings` : ""}`)
          } catch (err) {
            if (err instanceof TabroomSessionError) throw err
            reads.push({ ref, status: "empty", results: "public", rounds: [] })
            console.log(`  ! ${ref.name} (${ref.id}): ${(err as Error).message}`)
          }
        }
        if (tabroomOk) sources.push(client.signedIn ? "Tabroom API (ballots)" : "Tabroom public pairings")
      }
      const file = buildSeasonFile(format, season, matcher, reads, {
        fetchedAt: new Date().toISOString(),
        sources,
        tournamentsListed: listed + upstream.length,
      })
      const path = join(DATA, format, `${season}.json`)
      const old: HeadToHeadSeasonFile | null = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null
      if (!file.pairings.length && old?.pairings.length) {
        console.log(`${label}: no pairings found; keeping the existing file (${old.pairings.length} pairings)`)
        summary.push(`${label}: kept existing (${old.pairings.length} pairings)`)
        continue
      }
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, `${JSON.stringify(file)}\n`)
      const fmt = (index[format] ??= {})
      fmt[String(season)] = { pairings: file.pairings.length, teams: file.teams.length, tournaments: file.tournaments.length, results: file.results }
      const c = file.coverage
      const line = `${label}: ${file.pairings.length} pairings, ${file.teams.length} teams, ${file.tournaments.length} tournaments (${c.synced} read, ${c.loginRequired} login-required, ${c.empty} empty, ${c.pairingsRead} pairings read)`
      console.log(line)
      summary.push(line)
    } catch (err) {
      if (err instanceof TabroomSessionError) {
        console.error(err.message)
        process.exit(1)
      }
      console.error(`${label}: failed — ${(err as Error).message}`)
      summary.push(`${label}: failed — ${(err as Error).message}`)
    }
    mkdirSync(DATA, { recursive: true })
    const ordered = Object.fromEntries(
      Object.entries(index)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([f, bySeason]) => [f, Object.fromEntries(Object.entries(bySeason!).sort(([a], [b]) => b.localeCompare(a)))]),
    )
    writeFileSync(indexPath, `${JSON.stringify(ordered, null, 2)}\n`)
  }
}

console.log(`\n${client.networkRequests} network requests\n${summary.join("\n")}`)
