/**
 * @fileoverview One team's win–loss record at major tournaments, pulled from
 * the two results sources the rest of the site already uses:
 *
 * - College policy: College Debate Results (`COLLEGE_RESULTS_API`), whose
 *   `GET /teams?q=&year=` already returns each team's prelim record and elim
 *   wins/losses per tournament.
 * - High school Policy, PF and LD: Tabroom's JSON API (`TABROOM_API`). Round
 *   results need a signed-in session, so the caller passes `tabroomFetch`.
 *
 * The team page names a team by school plus last names (and, when the Elo
 * source has one, the initials code). Matching uses those, never a guessed
 * partnership. Majors are the format configs' `majors` lists for HS Policy
 * and LD; PF reuses that list; college uses the circuit's named invitationals
 * and nationals. District qualifiers stay out.
 *
 * A source that cannot be reached is reported on the result rather than
 * thrown, so the team page can keep rendering around a failed lookup.
 *
 * @module team-records
 */

import { COLLEGE_RESULTS_API, COLLEGE_RESULTS_SITE } from "./sync/college-participants"
import { TABROOM_API, TABROOM_SITE } from "./sync/parli-tabroom-rounds"
import { entryInitials, entryLastNames, schoolMatchScore } from "./team-lookup"
import type { RankingDatasetId } from "./types"

/** Which results database a row came from. */
export type TeamRecordSource = "tabroom" | "college-results"

/** One major tournament the team debated, already reduced to a single line. */
export interface TeamTournamentRecord {
  name: string
  /** `YYYY-MM-DD` when the source lists a start date. */
  date: string | null
  year: number
  wins: number
  losses: number
  /** Prelim `"5-1"`, then the elim level reached and any speaker awards: `"6-1 · Champion · 2nd speaker (Lee)"`. */
  record: string
  /** Elim level reached (`Champion`, `Finalist`, `Semifinalist`, ...), `null` when the team didn't clear. */
  elim?: string | null
  /** Speaker awards the team's debaters won there, best first. */
  speakers?: TeamSpeakerAward[]
  source: TeamRecordSource
  url: string | null
}

/** One debater's speaker award at a tournament. */
export interface TeamSpeakerAward {
  name: string
  /** 1-based speaker place. */
  rank: number
}

/** Speaker places shown as awards on a team's tournament line. */
export const TEAM_RECORD_SPEAKER_AWARD_PLACES = 10

/** Outcome of looking the team up in one source. */
export interface TeamRecordSourceStatus {
  source: TeamRecordSource
  /** `matched` when the team was found; `unmatched` when the source has no such team. */
  status: "matched" | "unmatched" | "skipped" | "error"
  matchedAs: string | null
  error: string | null
}

/** Payload of `GET /api/rankings/team-records`. */
export interface TeamRecordsResult {
  school: string
  team: string
  dataset: RankingDatasetId | string
  sources: TeamRecordSourceStatus[]
  tournaments: TeamTournamentRecord[]
}

/** Identity the team page already has. */
export interface TeamRecordsQuery {
  school: string
  team: string
  dataset: string
  teamCode?: string | null
  debaters?: readonly string[] | null
  /** Season end year (`2027` = 2026-27). Defaults to the current season. */
  seasonYear?: number
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

/** HS Policy / LD majors from the format configs (`hscx-config` / `hsld-config`). PF reuses this list. */
const HS_MAJORS = [
  "heart-of-texas",
  "glenbrooks",
  "greenhill",
  "emory",
  "cal",
  "harvard",
  "harvard-westlake",
  "ndca",
  "toc",
] as const

/** How each HS major slug is named on Tabroom. */
const HS_MAJOR_MATCH: Record<string, (name: string) => boolean> = {
  "heart-of-texas": (n) => /\bheart of texas\b/.test(n) && /\binvitational\b/.test(n) && !/\bdistrict\b/.test(n),
  glenbrooks: (n) => /\bglenbrooks\b/.test(n) && /\bspeech and debate\b/.test(n),
  greenhill: (n) => /\bgreenhill\b/.test(n) && /\b(fall classic|classic|invitational)\b/.test(n),
  emory: (n) => /\bbarkley forum\b/.test(n),
  cal: (n) => /\bcal invitational\b/.test(n),
  harvard: (n) => /\bharvard national\b/.test(n) && /\bspeech and debate\b/.test(n),
  "harvard-westlake": (n) => /\bharvard[- ]westlake\b/.test(n),
  ndca: (n) => /\bnational debate coaches association\b/.test(n) && !/\bscrimmage\b/.test(n),
  toc: (n) =>
    /\btournament of champions\b/.test(n) &&
    /\bannual\b/.test(n) &&
    !/\b(asia|gkc|state|qualifier)\b/.test(n),
}

/** College invitationals and nationals treated as majors. Qualifiers stay out. */
const COLLEGE_MAJOR_MATCH: ((name: string) => boolean)[] = [
  (n) => /\bnational debate tournament\b/.test(n) || /\bndt\b/.test(n),
  (n) => /\bceda\b/.test(n),
  (n) => /\bada nationals\b/.test(n),
  (n) => /\bshirley\b/.test(n),
  (n) => /\bharvard college\b/.test(n),
  (n) => /\bkentucky\b/.test(n),
  (n) => /\bowen l coon\b/.test(n) || (/\bnorthwestern\b/.test(n) && /\bdebate/.test(n)),
  (n) => /^texas\b/.test(n) || /\btexas \d{4}\b/.test(n),
  (n) => /\bgeorgetown\b/.test(n),
  (n) => /\bdartmouth\b/.test(n) && /\bround robin\b/.test(n),
]

const STYLE_EVENTS: Record<string, RegExp> = {
  hscx: /\b(policy|cx)\b/,
  cpd: /\b(policy|cx|ndt|ceda)\b/,
  hspf: /\b(public forum|pf|pfd)\b/,
  hsld: /\b(lincoln douglas|lincoln|ld|lde)\b/,
  hsld_sepoct: /\b(lincoln douglas|lincoln|ld|lde)\b/,
}

const LOWER_DIVISION = /\b(novice|nov|jv|junior varsity|middle school|ms|elementary|silver|bronze|beginner|rookie)\b/

/** Season year for `now` (July 1 rollover), matching the leaderboard. */
export function teamRecordsSeasonYear(now: Date = new Date()): number {
  return now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear()
}

function normalize(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

function isCollegeDataset(dataset: string): boolean {
  return dataset === "cpd"
}

function isHsDataset(dataset: string): boolean {
  return dataset === "hscx" || dataset === "hspf" || dataset === "hsld" || dataset === "hsld_sepoct"
}

/** Whether a College Debate Results tournament name is a major. */
export function isCollegeMajorTournament(name: string, type?: string | null): boolean {
  if (type === "qualifier" || /\b(qualifier|district)\b/.test(normalize(name))) return false
  const n = normalize(name)
  return COLLEGE_MAJOR_MATCH.some((match) => match(n))
}

/** Whether a Tabroom tournament name is one of the HS majors. */
export function isHsMajorTournament(name: string): boolean {
  const n = normalize(name)
  return HS_MAJORS.some((slug) => HS_MAJOR_MATCH[slug]?.(n))
}

/** "1st", "2nd", "3rd", "11th". */
function placeOrdinal(n: number): string {
  const mod100 = n % 100
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`
}

/** The finish of a team that lost an elim this many rounds before the final (0 = lost the final). */
const ELIM_LEVELS = [
  "Finalist",
  "Semifinalist",
  "Quarterfinalist",
  "Octafinalist",
  "Double-octafinalist",
  "Triple-octafinalist",
]

/**
 * The elim level a team reached: `Champion` when it won the last elim round,
 * else the round it went out in, named by its distance from the final.
 *
 * @param deepest - Index (0 = first elim round) of the deepest elim round the team debated.
 * @param won - Whether it won that round.
 * @param elimRounds - How many elim rounds the event has.
 */
export function elimLevel(deepest: number, won: boolean, elimRounds: number): string {
  const fromFinal = elimRounds - 1 - deepest - (won ? 1 : 0)
  if (fromFinal < 0) return "Champion"
  return ELIM_LEVELS[fromFinal] ?? "Elims"
}

/**
 * Elim level from elim wins and losses alone (College Debate Results has no
 * bracket size): no elim loss means the team won the tournament.
 */
export function elimLevelFromCounts(elimWins: number, elimLosses: number): string | null {
  if (elimWins + elimLosses === 0) return null
  if (elimLosses === 0) return "Champion"
  return elimWins === 0 ? "Cleared" : `Cleared · won ${elimWins} elim${elimWins === 1 ? "" : "s"}`
}

/**
 * One tournament line: the prelim record, then the elim level reached and any
 * speaker awards (`"6-1 · Champion · 2nd speaker (Sam Lee)"`).
 */
export function formatTeamRecord(
  wins: number,
  losses: number,
  elim: string | null = null,
  speakers: readonly TeamSpeakerAward[] = [],
): string {
  const parts = [`${wins}-${losses}`]
  if (elim) parts.push(elim)
  for (const award of speakers) parts.push(`${placeOrdinal(award.rank)} speaker (${award.name})`)
  return parts.join(" · ")
}

function parsePrelimRecord(value: string | null | undefined): { wins: number; losses: number } {
  const match = /^(\d+)\s*-\s*(\d+)/.exec((value ?? "").trim())
  if (!match) return { wins: 0, losses: 0 }
  return { wins: Number(match[1]), losses: Number(match[2]) }
}

function teamCodeOf(query: TeamRecordsQuery): string {
  const given = query.teamCode?.trim().toUpperCase()
  if (given) return given
  return entryInitials(query.team)
}

function lastNamesOf(query: TeamRecordsQuery): string[] {
  if (query.debaters?.length) {
    return query.debaters
      .map((name) => normalize(entryLastNames(name)[0] ?? ""))
      .filter(Boolean)
  }
  return entryLastNames(query.team).map((name) => normalize(name))
}

function splitCollegeTeamName(teamName: string): { school: string; code: string } | null {
  const match = /^(.+?)\s+([A-Za-z]{1,4})$/.exec(teamName.trim())
  if (!match) return null
  return { school: match[1], code: match[2].toUpperCase() }
}

function collegeTeamMatches(query: TeamRecordsQuery, teamName: string): boolean {
  const parsed = splitCollegeTeamName(teamName)
  if (!parsed) return schoolMatchScore(query.school, teamName) > 0
  const code = teamCodeOf(query)
  if (code && parsed.code !== code && [...parsed.code].sort().join("") !== [...code].sort().join("")) return false
  return schoolMatchScore(query.school, parsed.school) > 0
}

async function getJson<T>(fetcher: FetchLike, url: string): Promise<T> {
  const res = await fetcher(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) })
  if (!res.ok) {
    const error = new Error(`HTTP ${res.status} for ${url}`) as Error & { status: number }
    error.status = res.status
    throw error
  }
  return (await res.json()) as T
}

interface CollegeTeamRow {
  team_name: string
  tournament_name: string
  tournament_year: number
  prelim_record: string
  elim_wins: number
  elim_losses: number
}

interface CollegeTournamentRow {
  id: number
  name: string
  display_name: string | null
  tournament_type: string | null
  season: string
  start_date: string | null
}

async function listCollegeSeasonTournaments(fetcher: FetchLike, seasonLabel: string): Promise<CollegeTournamentRow[]> {
  const first = await getJson<{ results?: CollegeTournamentRow[]; total_pages?: number }>(
    fetcher,
    `${COLLEGE_RESULTS_API}/tournaments?season=${encodeURIComponent(seasonLabel)}&page=1&per_page=50`,
  )
  const all = [...(first.results ?? [])]
  const pages = Math.min(first.total_pages ?? 1, 10)
  for (let page = 2; page <= pages; page++) {
    const next = await getJson<{ results?: CollegeTournamentRow[] }>(
      fetcher,
      `${COLLEGE_RESULTS_API}/tournaments?season=${encodeURIComponent(seasonLabel)}&page=${page}&per_page=50`,
    )
    all.push(...(next.results ?? []))
  }
  return all
}

function collegeSeasonLabel(endYear: number): string {
  return `${endYear - 1}-${endYear}`
}

function collegeSearchQueries(query: TeamRecordsQuery): string[] {
  const code = teamCodeOf(query)
  const school = query.school.trim()
  const tokens = school.split(/\s+/).filter(Boolean)
  const short = tokens[tokens.length - 1] ?? school
  const queries = [code ? `${school} ${code}` : school, code ? `${short} ${code}` : short]
  return [...new Set(queries.filter(Boolean))]
}

/**
 * College Debate Results rows for this team at major tournaments, newest first.
 * Uses `GET /teams?q=&year=` — the same backend the video lookup already calls.
 */
export async function lookupCollegeTeamRecords(
  query: TeamRecordsQuery,
  fetcher: FetchLike = fetch,
): Promise<{ status: TeamRecordSourceStatus; tournaments: TeamTournamentRecord[] }> {
  const season = query.seasonYear ?? teamRecordsSeasonYear()
  const years = [season, season - 1, season - 2]
  try {
    const rows: CollegeTeamRow[] = []
    const seen = new Set<string>()
    let matchedAs: string | null = null
    for (const q of collegeSearchQueries(query)) {
      for (const year of years) {
        const batch = await getJson<CollegeTeamRow[]>(
          fetcher,
          `${COLLEGE_RESULTS_API}/teams?q=${encodeURIComponent(q)}&year=${year}`,
        )
        for (const row of batch ?? []) {
          if (!collegeTeamMatches(query, row.team_name)) continue
          matchedAs ??= row.team_name
          const key = `${row.team_name}|${row.tournament_name}|${row.tournament_year}`
          if (seen.has(key)) continue
          seen.add(key)
          rows.push(row)
        }
      }
      if (matchedAs) break
    }

    const dates = new Map<string, { date: string | null; id: number; type: string | null }>()
    // Key by name and calendar year: the same invitational repeats every
    // season, and a later listing must not overwrite this year's start date.
    for (const endYear of [season, season - 1]) {
      const listed = await listCollegeSeasonTournaments(fetcher, collegeSeasonLabel(endYear))
      for (const tourn of listed) {
        const name = tourn.display_name?.trim() || tourn.name
        const year = Number((tourn.start_date ?? "").slice(0, 4)) || endYear
        const meta = { date: tourn.start_date, id: tourn.id, type: tourn.tournament_type }
        dates.set(`${normalize(name)}|${year}`, meta)
        dates.set(`${normalize(tourn.name)}|${year}`, meta)
      }
    }

    const tournaments: TeamTournamentRecord[] = []
    for (const row of rows) {
      const meta =
        dates.get(`${normalize(row.tournament_name)}|${row.tournament_year}`) ??
        dates.get(`${normalize(row.tournament_name)}|${row.tournament_year + 1}`)
      if (!isCollegeMajorTournament(row.tournament_name, meta?.type)) continue
      const prelim = parsePrelimRecord(row.prelim_record)
      const elimWins = Number(row.elim_wins) || 0
      const elimLosses = Number(row.elim_losses) || 0
      const wins = prelim.wins + elimWins
      const losses = prelim.losses + elimLosses
      const elim = elimLevelFromCounts(elimWins, elimLosses)
      tournaments.push({
        name: row.tournament_name,
        date: meta?.date ?? `${row.tournament_year}-01-01`,
        year: row.tournament_year,
        wins,
        losses,
        record: formatTeamRecord(prelim.wins, prelim.losses, elim),
        elim,
        speakers: [],
        source: "college-results",
        url: meta ? `${COLLEGE_RESULTS_SITE}/tournaments/${meta.id}` : COLLEGE_RESULTS_SITE,
      })
    }
    tournaments.sort(compareNewestFirst)
    return {
      status: {
        source: "college-results",
        status: matchedAs ? "matched" : "unmatched",
        matchedAs,
        error: null,
      },
      tournaments,
    }
  } catch (error) {
    return {
      status: {
        source: "college-results",
        status: "error",
        matchedAs: null,
        error: error instanceof Error ? error.message : String(error),
      },
      tournaments: [],
    }
  }
}

interface TabroomTourn {
  id: number
  name: string
  start: string | null
}

interface TabroomEvent {
  id: number
  abbr: string
  name: string
  type: string
}

interface TabroomRound {
  id: number
  type: string | null
  name: number
  label: string | null
  Event?: { abbr?: string | null; id?: number | null } | null
}

interface TabroomEntry {
  code?: string | null
  name?: string | null
  side?: string | number | null
  schoolName?: string | null
  Speakers?: Record<string, { first?: string | null; last?: string | null }>
  Ballots?: Record<string, { winloss?: string | null }>
}

interface TabroomSection {
  bye?: number | boolean | null
  Entries?: Record<string, TabroomEntry>
}

async function listTabroomSeason(fetcher: FetchLike, seasonYear: number): Promise<TabroomTourn[]> {
  const startYear = seasonYear - 1
  const all: TabroomTourn[] = []
  for (let page = 0; page < 10; page++) {
    const params = new URLSearchParams({
      startAfter: `${startYear}-08-01T00:00:00.000Z`,
      startBefore: `${startYear + 1}-08-01T00:00:00.000Z`,
      limit: "500",
      offset: String(page * 500),
      fields: "id,name,start,state",
    })
    const batch = await getJson<TabroomTourn[]>(fetcher, `${TABROOM_API}/rest/tourns?${params}`)
    all.push(...(batch ?? []))
    if (!batch || batch.length < 500) break
  }
  return all
}

function pickEvents(dataset: string, events: TabroomEvent[]): TabroomEvent[] {
  const pattern = STYLE_EVENTS[dataset] ?? STYLE_EVENTS.hscx
  const ofStyle = events.filter((e) => e.type === "debate" && pattern.test(normalize(`${e.name} ${e.abbr}`)))
  const varsity = ofStyle.filter((e) => !LOWER_DIVISION.test(normalize(`${e.name} ${e.abbr}`)))
  return varsity.length > 0 ? varsity : ofStyle
}

function entryDebaterLastNames(entry: TabroomEntry): string[] {
  const speakers = Object.values(entry.Speakers ?? {})
    .map((s) => (s.last ?? "").trim())
    .filter(Boolean)
    .map((last) => normalize(last))
  if (speakers.length) return speakers
  return entryLastNames(entry.name ?? "")
}

function tabroomEntryMatches(query: TeamRecordsQuery, entry: TabroomEntry): boolean {
  const school = entry.schoolName ?? ""
  const code = (entry.code ?? "").trim()
  const codeLetters = code.includes(" ") ? (code.split(/\s+/).pop() ?? "") : code
  const wantedCode = teamCodeOf(query)
  const names = lastNamesOf(query)
  const haveNames = new Set(entryDebaterLastNames(entry))
  const namesMatch = names.length > 0 && names.every((n) => haveNames.has(n))
  const codeMatch =
    !!wantedCode &&
    !!codeLetters &&
    [...normalize(codeLetters)].sort().join("") === [...normalize(wantedCode)].sort().join("")
  if (!namesMatch && !codeMatch) return false
  if (school && schoolMatchScore(query.school, school) > 0) return true
  // Tabroom codes are often "School AB".
  if (code && schoolMatchScore(query.school, code.replace(/\s+[A-Za-z]{1,4}$/, "")) > 0) return true
  return namesMatch && !school
}

function sectionWinner(section: TabroomSection, ours: TabroomEntry, theirs: TabroomEntry): "win" | "loss" | null {
  let ourVotes = 0
  let theirVotes = 0
  const ids = new Set([...Object.keys(ours.Ballots ?? {}), ...Object.keys(theirs.Ballots ?? {})])
  if (ids.size === 0) return null
  for (const id of ids) {
    const a = ours.Ballots?.[id]?.winloss?.toUpperCase()
    const b = theirs.Ballots?.[id]?.winloss?.toUpperCase()
    if (a === "W" && b !== "W") ourVotes++
    else if (b === "W" && a !== "W") theirVotes++
  }
  if (ourVotes === theirVotes) return null
  return ourVotes > theirVotes ? "win" : "loss"
}

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  let i = 0
  async function worker() {
    while (i < items.length) {
      const index = i++
      out[index] = await fn(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()))
  return out
}

function isElimRound(round: TabroomRound): boolean {
  return round.type === "elim" || round.type === "final"
}

interface TabroomResultsIndexEvent {
  id?: number
  abbr?: string
  ResultSets?: Array<{ id: number; tag?: string | null; label?: string | null; createdAt?: string | null }>
}

interface TabroomResultSet {
  results?: Array<{
    rank?: number | null
    place?: string | null
    Entry?: { code?: string | null; name?: string | null } | null
    Student?: { first?: string | null; last?: string | null } | null
  }>
}

/**
 * Speaker awards the team's debaters won at a tournament, from the event's
 * published speaker-awards result set (top {@link TEAM_RECORD_SPEAKER_AWARD_PLACES}
 * places). Best effort: a tournament with no published set, or a failed read,
 * gives none.
 */
async function readTabroomSpeakerAwards(
  fetcher: FetchLike,
  tournId: number,
  events: readonly TabroomEvent[],
  ours: TabroomEntry,
): Promise<TeamSpeakerAward[]> {
  if (events.length === 0) return []
  const lastNames = new Set(entryDebaterLastNames(ours))
  const ourCode = normalize(ours.code ?? "")
  try {
    const index = await getJson<Record<string, TabroomResultsIndexEvent>>(fetcher, `${TABROOM_API}/rest/tourns/${tournId}/results`)
    const awards: TeamSpeakerAward[] = []
    for (const event of Object.values(index ?? {})) {
      if (!events.some((e) => e.id === event.id || (event.abbr && e.abbr === event.abbr))) continue
      const set = [...(event.ResultSets ?? [])]
        .filter((s) => /speaker/i.test(`${s.tag ?? ""} ${s.label ?? ""}`) && !/prelim\s*seed/i.test(s.label ?? ""))
        .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || b.id - a.id)[0]
      if (!set) continue
      const sets = await getJson<TabroomResultSet[]>(fetcher, `${TABROOM_API}/rest/tourns/${tournId}/results/${set.id}`)
      for (const row of sets?.[0]?.results ?? []) {
        const place = Number(row.rank ?? Number.parseInt(row.place ?? "", 10))
        if (!Number.isFinite(place) || place < 1 || place > TEAM_RECORD_SPEAKER_AWARD_PLACES) continue
        const last = normalize(row.Student?.last ?? "")
        if (!last || !lastNames.has(last)) continue
        const code = normalize(row.Entry?.code ?? "")
        if (code && ourCode && code !== ourCode) continue
        const name = [row.Student?.first, row.Student?.last].filter(Boolean).join(" ").trim()
        if (!awards.some((a) => a.name === name)) awards.push({ name, rank: place })
      }
    }
    return awards.sort((a, b) => a.rank - b.rank)
  } catch {
    return []
  }
}

async function readTabroomMajorRecord(
  fetcher: FetchLike,
  query: TeamRecordsQuery,
  tourn: TabroomTourn,
): Promise<TeamTournamentRecord | null> {
  const invite = await getJson<{ Events?: TabroomEvent[] }>(fetcher, `${TABROOM_API}/rest/tourns/${tourn.id}/invite`)
  const events = pickEvents(query.dataset, invite.Events ?? [])
  if (events.length === 0) return null
  const rounds = await getJson<TabroomRound[]>(fetcher, `${TABROOM_API}/rest/tourns/${tourn.id}/rounds`)
  let wins = 0
  let losses = 0
  let elimWins = 0
  let elimLosses = 0
  let found = false
  let elim: string | null = null
  let ourEntry: TabroomEntry | null = null
  const matchedEvents: TabroomEvent[] = []
  for (const event of events) {
    const ofEvent = (rounds ?? []).filter((r) => r.Event?.abbr === event.abbr || r.Event?.id === event.id)
    // Elim rounds in order, so the deepest one the team debated names its level.
    const elimRounds = ofEvent
      .filter((r) => isElimRound(r))
      .sort((a, b) => Number(a.name) - Number(b.name))
    let deepest: { index: number; won: boolean } | null = null
    let inEvent = false
    for (const round of ofEvent) {
      const page = await getJson<{ Sections?: Record<string, TabroomSection> }>(
        fetcher,
        `${TABROOM_API}/pages/invite/${tourn.id}/${encodeURIComponent(event.abbr)}/${encodeURIComponent(String(round.name))}/results`,
      )
      for (const section of Object.values(page.Sections ?? {})) {
        if (section.bye) continue
        const entries = Object.values(section.Entries ?? {})
        const ours = entries.find((e) => tabroomEntryMatches(query, e))
        if (!ours) continue
        found = true
        inEvent = true
        ourEntry ??= ours
        const theirs = entries.find((e) => e !== ours)
        if (!theirs) continue
        const outcome = sectionWinner(section, ours, theirs)
        if (!outcome) continue
        const isElim = isElimRound(round)
        if (outcome === "win") {
          wins++
          if (isElim) elimWins++
        } else {
          losses++
          if (isElim) elimLosses++
        }
        if (isElim) {
          const index = elimRounds.indexOf(round)
          if (index >= 0 && (!deepest || index >= deepest.index)) deepest = { index, won: outcome === "win" }
        }
      }
    }
    if (inEvent) matchedEvents.push(event)
    if (deepest) elim = elimLevel(deepest.index, deepest.won, elimRounds.length)
  }
  if (!found) return null
  const speakers = ourEntry ? await readTabroomSpeakerAwards(fetcher, tourn.id, matchedEvents, ourEntry) : []
  const prelimWins = wins - elimWins
  const prelimLosses = losses - elimLosses
  return {
    name: tourn.name,
    date: tourn.start?.slice(0, 10) ?? null,
    year: Number((tourn.start ?? "").slice(0, 4)) || (query.seasonYear ?? teamRecordsSeasonYear()),
    wins,
    losses,
    record: formatTeamRecord(prelimWins, prelimLosses, elim, speakers),
    elim,
    speakers,
    source: "tabroom",
    url: `${TABROOM_SITE}/index/tourn/index.mhtml?tourn_id=${tourn.id}`,
  }
}

/**
 * Tabroom records for this team at the season's majors. Round results need
 * the signed-in `fetcher` the app already uses for video lookups.
 */
export async function lookupTabroomTeamRecords(
  query: TeamRecordsQuery,
  fetcher: FetchLike = fetch,
): Promise<{ status: TeamRecordSourceStatus; tournaments: TeamTournamentRecord[] }> {
  const season = query.seasonYear ?? teamRecordsSeasonYear()
  try {
    const listed = [...(await listTabroomSeason(fetcher, season)), ...(await listTabroomSeason(fetcher, season - 1))]
    const majors = listed.filter((t) =>
      isCollegeDataset(query.dataset) ? isCollegeMajorTournament(t.name) : isHsMajorTournament(t.name),
    )
    // One tournament per major name+year: Tabroom lists speech-only copies too.
    const unique = new Map<string, TabroomTourn>()
    for (const tourn of majors) {
      const key = `${normalize(tourn.name)}|${(tourn.start ?? "").slice(0, 4)}`
      if (!unique.has(key)) unique.set(key, tourn)
    }
    const reads = await mapPool([...unique.values()], 3, async (tourn) => {
      try {
        return await readTabroomMajorRecord(fetcher, query, tourn)
      } catch (error) {
        const status = (error as { status?: number }).status
        if (status === 401 || status === 403) throw error
        return null
      }
    })
    const tournaments = reads.filter((row): row is TeamTournamentRecord => row !== null).sort(compareNewestFirst)
    return {
      status: {
        source: "tabroom",
        status: tournaments.length > 0 ? "matched" : "unmatched",
        matchedAs: tournaments.length > 0 ? `${query.school} ${query.team}` : null,
        error: null,
      },
      tournaments,
    }
  } catch (error) {
    const status = (error as { status?: number }).status
    const message =
      status === 401 || status === 403
        ? "Tabroom round results need a signed-in session."
        : error instanceof Error
          ? error.message
          : String(error)
    return {
      status: { source: "tabroom", status: "error", matchedAs: null, error: message },
      tournaments: [],
    }
  }
}

function compareNewestFirst(a: TeamTournamentRecord, b: TeamTournamentRecord): number {
  const da = a.date ?? `${a.year}-01-01`
  const db = b.date ?? `${b.year}-01-01`
  if (da !== db) return db.localeCompare(da)
  return b.year - a.year || a.name.localeCompare(b.name)
}

function mergeTournaments(rows: TeamTournamentRecord[]): TeamTournamentRecord[] {
  const byKey = new Map<string, TeamTournamentRecord>()
  for (const row of rows) {
    const key = `${normalize(row.name)}|${row.year}`
    const prev = byKey.get(key)
    // Prefer the format's native source when both found the same tournament.
    if (!prev) byKey.set(key, row)
  }
  return [...byKey.values()].sort(compareNewestFirst)
}

/**
 * Find `query`'s team in Tabroom and College Debate Results and return one
 * line per major tournament, most recent first. Never throws: a source
 * failure is recorded on `sources` so the rest of the page can still load.
 */
export async function lookupTeamRecords(
  query: TeamRecordsQuery,
  fetchers: { college?: FetchLike; tabroom?: FetchLike } = {},
): Promise<TeamRecordsResult> {
  const seasonYear = query.seasonYear ?? teamRecordsSeasonYear()
  const full = { ...query, seasonYear }
  const tabroomWanted = isHsDataset(query.dataset) || isCollegeDataset(query.dataset) || !query.dataset

  const sources: TeamRecordSourceStatus[] = []
  const tournaments: TeamTournamentRecord[] = []

  // Both sources are always asked: college pages live on College Debate
  // Results, HS pages on Tabroom, and a mis-tagged team still gets a lookup.
  const college = await lookupCollegeTeamRecords(full, fetchers.college ?? fetch)
  sources.push(college.status)
  tournaments.push(...college.tournaments)

  if (tabroomWanted) {
    // Walking Tabroom majors is many signed-in round reads. College pages
    // already have College Debate Results, so Tabroom is the fallback when
    // that search found no record.
    if (isCollegeDataset(query.dataset) && college.tournaments.length > 0) {
      sources.push({ source: "tabroom", status: "skipped", matchedAs: null, error: null })
    } else {
      const tabroom = await lookupTabroomTeamRecords(full, fetchers.tabroom ?? fetch)
      sources.push(tabroom.status)
      tournaments.push(...tabroom.tournaments)
    }
  } else {
    sources.push({ source: "tabroom", status: "skipped", matchedAs: null, error: null })
  }

  return {
    school: query.school,
    team: query.team,
    dataset: query.dataset,
    sources,
    tournaments: mergeTournaments(tournaments),
  }
}
