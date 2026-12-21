/**
 * @fileoverview College Parli rankings derived from the NPTE head-to-head
 * snapshot (`data/college-parli-h2h.json`, fetched from
 * `debate/debate-ranking-college-parli` `data/h2h.json`).
 *
 * That file is matchups only: each row is
 * `[season, tournament, round, type, aNames, aSchool, bNames, bSchool, sideA, winner, ballots, judges, status, note, tOrder, rOrder, aPid, bPid]`.
 * It publishes no points, Elo, or ranks. Rankings here count only debates the
 * source marks CONFIRMED or INFERRED with a winner of `a` or `b` (the same
 * rule the source Head-to-Head page uses). Walkovers, forfeits, double wins,
 * unknown results, and rows missing a school or partnership stay out of the
 * records.
 *
 * Season teams rank by counted wins, then win rate, then elimination wins.
 * Season schools sum every team's counted debates at that school. All-time
 * lists sum those season records across finished seasons. Nothing is invented
 * for a missing opponent, school, or result.
 * @module sync/college-parli-rankings
 */

/** Upstream snapshot this package scrapes. */
export const COLLEGE_PARLI_H2H_URL =
  "https://raw.githubusercontent.com/debate/debate-ranking-college-parli/refs/heads/main/data/h2h.json"

/** Same-origin season rankings route. */
export const COLLEGE_PARLI_PATH = "/api/rankings/college-parli"

/** Same-origin all-time rankings route. */
export const COLLEGE_PARLI_ALL_TIME_PATH = "/api/rankings/college-parli/all-time"

/** Statuses the source counts as debates. */
export const COLLEGE_PARLI_COUNTED_STATUSES = ["CONFIRMED", "INFERRED"] as const

/** One raw `h2h.json` row, 18 fields, as the source publishes them. */
export type CollegeParliH2hRow = [
  season: string,
  tournament: string,
  round: string,
  type: string,
  aNames: string[],
  aSchool: string,
  bNames: string[],
  bSchool: string,
  sideA: string,
  winner: string,
  ballots: string,
  judges: string,
  status: string,
  note: string,
  tOrder: number,
  rOrder: number,
  aPid: string,
  bPid: string,
]

/** Body of the scraped `h2h.json`. */
export interface CollegeParliH2hFile {
  m: CollegeParliH2hRow[]
}

/** One team on a season list. */
export interface CollegeParliTeamRow {
  rank: number
  school: string
  /** Partnership name as the source gives it (`"A & B"`). */
  debaters: string
  wins: number
  losses: number
  /** Counted debates (`wins + losses`). */
  rounds: number
  /** `100 * wins / rounds`, one decimal; `null` when the team had no counted debate. */
  winPct: number | null
  elimWins: number
  elimLosses: number
}

/** One school on a season list. */
export interface CollegeParliSchoolRow {
  rank: number
  school: string
  teams: number
  wins: number
  losses: number
  rounds: number
  winPct: number | null
  elimWins: number
  elimLosses: number
}

/** What the scrape kept and dropped for one season or the whole file. */
export interface CollegeParliCoverage {
  meetings: number
  counted: number
  skippedStatus: number
  missingWinner: number
  incomplete: number
  tournaments: number
}

/** One season's derived tables. */
export interface CollegeParliSeasonRankings {
  /** Source label, `"2024-2025"`. */
  season: string
  teams: CollegeParliTeamRow[]
  schools: CollegeParliSchoolRow[]
  coverage: CollegeParliCoverage
}

/** Seed snapshot written by `bun run sync-college-parli`. */
export interface CollegeParliRankingsSnapshot {
  sourceUrl: string
  fetchedAt: string
  /** Season labels newest first. */
  seasons: string[]
  bySeason: Record<string, CollegeParliSeasonRankings>
  coverage: CollegeParliCoverage
}

/** One all-time team. */
export interface CollegeParliAllTimeTeam {
  rank: number
  school: string
  debaters: string
  wins: number
  losses: number
  rounds: number
  winPct: number | null
  seasons: number
  firstSeason: string
  lastSeason: string
  bestRank: number
  firstPlaces: number
}

/** One all-time school. */
export interface CollegeParliAllTimeSchool {
  rank: number
  school: string
  wins: number
  losses: number
  rounds: number
  winPct: number | null
  seasons: number
  bestRank: number
  firstPlaces: number
}

/** Body of {@link COLLEGE_PARLI_ALL_TIME_PATH}. */
export interface CollegeParliAllTimeResponse {
  /** Finished seasons the lists count, newest first. */
  seasons: string[]
  /** Every season in the snapshot, newest first, for the season picker. */
  availableSeasons: string[]
  teams: CollegeParliAllTimeTeam[]
  schools: CollegeParliAllTimeSchool[]
  source: "database"
}

/** Body of {@link COLLEGE_PARLI_PATH}. */
export interface CollegeParliRankingsResponse {
  source: "database"
  seasons: string[]
  rankings: CollegeParliSeasonRankings | null
}

const SEASON_RE = /^(\d{4})-(\d{4})$/

/** `"2024-2025"` → `"2025"` (the year the season ends in). */
export function collegeParliSeasonEndYear(season: string): string | null {
  const match = SEASON_RE.exec(season)
  if (!match) return null
  const start = Number(match[1])
  const end = Number(match[2])
  if (end !== start + 1) return null
  return String(end)
}

/** `"2025"` → `"2024-2025"` when that season is in `seasons`. */
export function collegeParliSeasonForYear(year: string, seasons: readonly string[]): string | undefined {
  return seasons.find((season) => collegeParliSeasonEndYear(season) === year)
}

/** Season end years newest first. */
export function collegeParliSeasonYears(seasons: readonly string[]): string[] {
  return seasons.map(collegeParliSeasonEndYear).filter((year): year is string => year !== null)
}

function winPct(wins: number, losses: number): number | null {
  const rounds = wins + losses
  if (rounds === 0) return null
  return Math.round((1000 * wins) / rounds) / 10
}

function isCounted(row: CollegeParliH2hRow): boolean {
  return (
    (COLLEGE_PARLI_COUNTED_STATUSES as readonly string[]).includes(row[12]) &&
    (row[9] === "a" || row[9] === "b")
  )
}

function partnership(names: string[], pid: string): string {
  const labeled = pid.trim()
  if (labeled) return labeled
  return names.map((n) => n.trim()).filter(Boolean).join(" & ")
}

function emptyCoverage(): CollegeParliCoverage {
  return { meetings: 0, counted: 0, skippedStatus: 0, missingWinner: 0, incomplete: 0, tournaments: 0 }
}

function assignRanks<T extends { rank: number }>(
  rows: T[],
  same: (a: T, b: T) => boolean,
): T[] {
  rows.forEach((row, i) => {
    row.rank = i > 0 && same(rows[i - 1]!, row) ? rows[i - 1]!.rank : i + 1
  })
  return rows
}

interface TeamAcc {
  school: string
  debaters: string
  wins: number
  losses: number
  elimWins: number
  elimLosses: number
}

function teamKey(school: string, debaters: string): string {
  return `${school}\0${debaters}`
}

function addResult(acc: TeamAcc, won: boolean, elim: boolean): void {
  if (won) acc.wins += 1
  else acc.losses += 1
  if (elim) {
    if (won) acc.elimWins += 1
    else acc.elimLosses += 1
  }
}

function rankTeams(accs: TeamAcc[]): CollegeParliTeamRow[] {
  const rows = accs
    .map((acc) => ({
      rank: 0,
      school: acc.school,
      debaters: acc.debaters,
      wins: acc.wins,
      losses: acc.losses,
      rounds: acc.wins + acc.losses,
      winPct: winPct(acc.wins, acc.losses),
      elimWins: acc.elimWins,
      elimLosses: acc.elimLosses,
    }))
    .filter((row) => row.rounds > 0)
    .sort(
      (a, b) =>
        b.wins - a.wins ||
        (b.winPct ?? -1) - (a.winPct ?? -1) ||
        b.elimWins - a.elimWins ||
        a.losses - b.losses ||
        a.school.localeCompare(b.school) ||
        a.debaters.localeCompare(b.debaters),
    )
  return assignRanks(rows, (a, b) => a.wins === b.wins && a.winPct === b.winPct && a.elimWins === b.elimWins)
}

function rankSchools(teams: readonly CollegeParliTeamRow[]): CollegeParliSchoolRow[] {
  const bySchool = new Map<string, CollegeParliSchoolRow>()
  for (const team of teams) {
    const row =
      bySchool.get(team.school) ??
      ({
        rank: 0,
        school: team.school,
        teams: 0,
        wins: 0,
        losses: 0,
        rounds: 0,
        winPct: null,
        elimWins: 0,
        elimLosses: 0,
      } satisfies CollegeParliSchoolRow)
    row.teams += 1
    row.wins += team.wins
    row.losses += team.losses
    row.rounds += team.rounds
    row.elimWins += team.elimWins
    row.elimLosses += team.elimLosses
    bySchool.set(team.school, row)
  }
  const rows = [...bySchool.values()]
    .map((row) => ({ ...row, winPct: winPct(row.wins, row.losses) }))
    .sort(
      (a, b) =>
        b.wins - a.wins ||
        (b.winPct ?? -1) - (a.winPct ?? -1) ||
        b.elimWins - a.elimWins ||
        a.losses - b.losses ||
        a.school.localeCompare(b.school),
    )
  return assignRanks(rows, (a, b) => a.wins === b.wins && a.winPct === b.winPct && a.elimWins === b.elimWins)
}

function parseFile(input: CollegeParliH2hFile | unknown): CollegeParliH2hRow[] {
  if (!input || typeof input !== "object" || !Array.isArray((input as CollegeParliH2hFile).m)) {
    throw new Error("college parli h2h: expected { m: rows[] }")
  }
  return (input as CollegeParliH2hFile).m
}

/**
 * Builds season team and school tables from a scraped h2h file.
 * Seasons are the distinct source labels (`"2021-2022"` …), newest first.
 */
export function buildCollegeParliRankings(
  input: CollegeParliH2hFile | unknown,
  { sourceUrl = COLLEGE_PARLI_H2H_URL, fetchedAt = new Date().toISOString() }: { sourceUrl?: string; fetchedAt?: string } = {},
): CollegeParliRankingsSnapshot {
  const rows = parseFile(input)
  const seasons = [...new Set(rows.map((row) => row[0]).filter((season) => collegeParliSeasonEndYear(season)))].sort(
    (a, b) => Number(collegeParliSeasonEndYear(b)) - Number(collegeParliSeasonEndYear(a)),
  )

  const bySeason: Record<string, CollegeParliSeasonRankings> = {}
  const total = emptyCoverage()
  const allTournaments = new Set<string>()

  for (const season of seasons) {
    const teams = new Map<string, TeamAcc>()
    const coverage = emptyCoverage()
    const tournaments = new Set<string>()

    const touch = (school: string, debaters: string): TeamAcc | null => {
      if (!school.trim() || !debaters.trim()) return null
      const key = teamKey(school, debaters)
      const acc = teams.get(key) ?? { school, debaters, wins: 0, losses: 0, elimWins: 0, elimLosses: 0 }
      teams.set(key, acc)
      return acc
    }

    for (const row of rows) {
      if (row[0] !== season) continue
      coverage.meetings += 1
      total.meetings += 1
      tournaments.add(row[1])
      allTournaments.add(`${season}\0${row[1]}`)

      const aSchool = String(row[5] ?? "").trim()
      const bSchool = String(row[7] ?? "").trim()
      const aDebaters = partnership(Array.isArray(row[4]) ? row[4] : [], String(row[16] ?? ""))
      const bDebaters = partnership(Array.isArray(row[6]) ? row[6] : [], String(row[17] ?? ""))
      const a = touch(aSchool, aDebaters)
      const b = touch(bSchool, bDebaters)
      if (!a || !b) {
        coverage.incomplete += 1
        total.incomplete += 1
        continue
      }
      if (!(COLLEGE_PARLI_COUNTED_STATUSES as readonly string[]).includes(row[12])) {
        coverage.skippedStatus += 1
        total.skippedStatus += 1
        continue
      }
      if (row[9] !== "a" && row[9] !== "b") {
        coverage.missingWinner += 1
        total.missingWinner += 1
        continue
      }
      coverage.counted += 1
      total.counted += 1
      const elim = row[3] === "e"
      addResult(a, row[9] === "a", elim)
      addResult(b, row[9] === "b", elim)
    }

    coverage.tournaments = tournaments.size
    const teamRows = rankTeams([...teams.values()])
    bySeason[season] = { season, teams: teamRows, schools: rankSchools(teamRows), coverage }
  }

  total.tournaments = allTournaments.size
  return { sourceUrl, fetchedAt, seasons, bySeason, coverage: total }
}

/**
 * All-time teams and schools over finished seasons (`end year <= lastYear`).
 * A team is one partnership at one school; records add across seasons.
 */
export function buildCollegeParliAllTime(
  snapshot: Pick<CollegeParliRankingsSnapshot, "seasons" | "bySeason">,
  { lastYear = Infinity }: { lastYear?: number } = {},
): Pick<CollegeParliAllTimeResponse, "seasons" | "teams" | "schools"> {
  const counted = snapshot.seasons.filter((season) => {
    const end = collegeParliSeasonEndYear(season)
    return Boolean(end && Number(end) <= lastYear && (snapshot.bySeason[season]?.teams.length ?? 0) > 0)
  })

  const teams = new Map<
    string,
    {
      school: string
      debaters: string
      wins: number
      losses: number
      rounds: number
      seasons: number
      firstSeason: string
      lastSeason: string
      bestRank: number
      firstPlaces: number
    }
  >()
  const schools = new Map<
    string,
    {
      school: string
      wins: number
      losses: number
      rounds: number
      seasons: number
      bestRank: number
      firstPlaces: number
    }
  >()

  // Oldest first so firstSeason is the earliest label.
  for (const season of [...counted].reverse()) {
    const table = snapshot.bySeason[season]
    if (!table) continue
    for (const team of table.teams) {
      const key = teamKey(team.school, team.debaters)
      const acc =
        teams.get(key) ??
        {
          school: team.school,
          debaters: team.debaters,
          wins: 0,
          losses: 0,
          rounds: 0,
          seasons: 0,
          firstSeason: season,
          lastSeason: season,
          bestRank: team.rank,
          firstPlaces: 0,
        }
      acc.wins += team.wins
      acc.losses += team.losses
      acc.rounds += team.rounds
      acc.seasons += 1
      acc.lastSeason = season
      acc.bestRank = Math.min(acc.bestRank, team.rank)
      if (team.rank === 1) acc.firstPlaces += 1
      teams.set(key, acc)
    }
    for (const school of table.schools) {
      const acc =
        schools.get(school.school) ??
        {
          school: school.school,
          wins: 0,
          losses: 0,
          rounds: 0,
          seasons: 0,
          bestRank: school.rank,
          firstPlaces: 0,
        }
      acc.wins += school.wins
      acc.losses += school.losses
      acc.rounds += school.rounds
      acc.seasons += 1
      acc.bestRank = Math.min(acc.bestRank, school.rank)
      if (school.rank === 1) acc.firstPlaces += 1
      schools.set(school.school, acc)
    }
  }

  const teamRows = assignRanks(
    [...teams.values()]
      .map((acc) => ({
        rank: 0,
        school: acc.school,
        debaters: acc.debaters,
        wins: acc.wins,
        losses: acc.losses,
        rounds: acc.rounds,
        winPct: winPct(acc.wins, acc.losses),
        seasons: acc.seasons,
        firstSeason: acc.firstSeason,
        lastSeason: acc.lastSeason,
        bestRank: acc.bestRank,
        firstPlaces: acc.firstPlaces,
      }))
      .sort(
        (a, b) =>
          b.wins - a.wins ||
          (b.winPct ?? -1) - (a.winPct ?? -1) ||
          a.bestRank - b.bestRank ||
          a.school.localeCompare(b.school) ||
          a.debaters.localeCompare(b.debaters),
      ),
    (a, b) => a.wins === b.wins && a.winPct === b.winPct,
  )

  const schoolRows = assignRanks(
    [...schools.values()]
      .map((acc) => ({
        rank: 0,
        school: acc.school,
        wins: acc.wins,
        losses: acc.losses,
        rounds: acc.rounds,
        winPct: winPct(acc.wins, acc.losses),
        seasons: acc.seasons,
        bestRank: acc.bestRank,
        firstPlaces: acc.firstPlaces,
      }))
      .sort(
        (a, b) =>
          b.wins - a.wins ||
          (b.winPct ?? -1) - (a.winPct ?? -1) ||
          a.bestRank - b.bestRank ||
          a.school.localeCompare(b.school),
      ),
    (a, b) => a.wins === b.wins && a.winPct === b.winPct,
  )

  return { seasons: counted, teams: teamRows, schools: schoolRows }
}

/** True when a row is a counted debate; exported for tests. */
export function collegeParliRowIsCounted(row: CollegeParliH2hRow): boolean {
  return isCounted(row)
}
