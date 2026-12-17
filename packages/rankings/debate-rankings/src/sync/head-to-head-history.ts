/**
 * @fileoverview The "Who debated whom" history: who debated whom in each of
 * the ten seasons before the current one, per major format, read from Tabroom
 * and written as the compact season files under `data/head-to-head/` that the
 * graph's season select loads (see `leaderboard/network/headToHeadSeasons.ts`).
 *
 * For each format and season:
 *
 * 1. **Ranking** — the season's best-ranked teams, as the rankings page shows
 *    that season: Extinction.GG's Elo files for PF, LD, HS Policy and College
 *    Policy (public JSON), the bundled NPDL points for Parli. Only rounds
 *    between two of the top {@link HEAD_TO_HEAD_TEAM_LIMIT} are kept.
 * 2. **Tournaments** — PF, LD and HS Policy: the season's TOC bid tournaments
 *    (Extinction.GG's bid list, with Tabroom ids) plus the TOC; College
 *    Policy: the NDT/CEDA circuit's calendar plus the NDT; Parli: the NPDL
 *    circuit's calendar. Calendars take `&year=<start year>`.
 * 3. **Rounds** — with `TABROOM_API_KEY` (the `TabroomToken` cookie of a
 *    signed-in browser), Tabroom's JSON API: `/rest/tourns/:id/rounds` and
 *    `/pages/invite/:id/:event/:round/results`, which carry each section's
 *    sides and every judge's ballot. Without it, the public pairing pages,
 *    which carry sides but no results (elimination winners are inferred from
 *    who advanced). Tabroom serves most past tournaments' pages only to a
 *    signed-in session; those are counted as `loginRequired`.
 * 4. **Upstream history** — the `debate-rankings-sync-data` submodule's git
 *    history keeps whole past seasons of Tabroom round exports with ballots
 *    (see {@link UPSTREAM_HISTORY}); the CLI reads them with `git show`.
 *
 * Every request goes through {@link TabroomClient}: a pause between network
 * requests, retries with backoff on 429 / 5xx, and a raw response cache, so a
 * stopped run picks up where it left off.
 * @module sync/head-to-head-history
 */

import {
  combineDebateData,
  extinctionEntries,
  EXTINCTION_BASE_URL,
  EXTINCTION_FORMAT_PREFIX,
  extinctionSeasonCode,
  type BidsResponse,
  type DebateFormat,
  type RatingsResponse,
} from "../extinction"
import { offsetEntryRatings, rankBySiteRating } from "../rating-offset"
import { SIDE_BIAS_CHAMPIONSHIPS } from "../side-bias"
import { normalizeStateCode } from "../schools/school-location"
import type { RankingEntry } from "../types"
import {
  parseTournamentEntries,
  parseTournamentRounds,
  tournamentLabel,
  type TournamentCsvs,
} from "../leaderboard/network/headToHeadNetwork"
import {
  HEAD_TO_HEAD_TEAM_LIMIT,
  RESULT,
  SeasonFileBuilder,
  type HeadToHeadFormat,
  type HeadToHeadSeasonFile,
  type PairingResult,
  type SeasonCoverage,
} from "../leaderboard/network/headToHeadSeasons"
import type { matchEntryCodes, parliTeamId } from "../leaderboard/network/parliEntryCodes"
import { debatersKey, schoolSimilarity } from "./sync-toc-bids-sheet"
import type { NpdlRankingRow } from "./sync-npdl-rankings"
import {
  inferAdvancementResults,
  isElimLabel,
  isVarsityParliEvent,
  NPDL_CIRCUIT_ID,
  parseCircuitCalendar,
  parsePairings,
  parsePostingsIndex,
  postingsIndexUrl,
  roundPostingUrl,
  TABROOM_API,
  TABROOM_SITE,
  TABROOM_USER_AGENT,
  type ParliRound,
} from "./parli-tabroom-rounds"

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

/** The NDT/CEDA (college policy) circuit on Tabroom. */
export const NDT_CEDA_CIRCUIT_ID = 43

/** Extinction.GG's name for each high school and college format. */
export const EXTINCTION_FORMAT: Partial<Record<HeadToHeadFormat, DebateFormat>> = {
  pf: "hspf",
  ld: "hsld",
  policy: "hspolicy",
  college: "collegepolicy",
}

/**
 * Past seasons kept whole in the `debate-rankings-sync-data` history: the
 * commit before the season's folders were cleared, and the folder each format
 * read. The repository started in December 2025, so 2025-26 is the only one;
 * it ranked no HS Policy that season.
 */
export const UPSTREAM_HISTORY: Record<number, { commit: string; dirs: Partial<Record<HeadToHeadFormat, string>> }> = {
  2026: { commit: "cd7cecf5facfb78045d544beacf9a15f49460011", dirs: { pf: "hspf", ld: "hsld", college: "cpd" } },
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

/** A response as cached: where it ended up after redirects, and its body. */
export interface CachedResponse {
  url: string
  finalUrl: string
  status: number
  body: string
}

/** Where raw responses are kept between runs (a git-ignored folder in the CLI). */
export interface ResponseCache {
  get(key: string): Promise<CachedResponse | null>
  set(key: string, value: CachedResponse): Promise<void>
}

/** Thrown when the API refuses a signed-in read: the `TABROOM_API_KEY` has expired or is wrong. */
export class TabroomSessionError extends Error {
  constructor(url: string, status: number) {
    super(`Tabroom answered ${status} for ${url} with TABROOM_API_KEY set: the TabroomToken has expired or is wrong.`)
    this.name = "TabroomSessionError"
  }
}

export interface TabroomClientOptions {
  fetchImpl?: typeof fetch
  /** `TabroomToken=…` (`getTabroomCookie()`); with it, Tabroom pages and the round API are read signed in. */
  cookie?: string
  /** Pause before each network request, in ms (default 500). Cached responses skip it. */
  delayMs?: number
  cache?: ResponseCache
  log?: (line: string) => void
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Whether a Tabroom page answer is its login wall (a 200 after a redirect to the login form). */
export const isLoginWall = (res: Pick<CachedResponse, "finalUrl" | "status">) =>
  res.status === 401 || res.status === 403 || /user\/login\/login\.mhtml/.test(res.finalUrl)

/** Polite, cached GETs to Tabroom and Extinction.GG. */
export class TabroomClient {
  readonly signedIn: boolean
  /** Requests that went to the network (not the cache). */
  networkRequests = 0

  constructor(private readonly opts: TabroomClientOptions = {}) {
    this.signedIn = !!opts.cookie
  }

  /**
   * GETs `url`. Tabroom requests carry the session cookie when there is one;
   * the cache key says whether they did, so a later signed-in run never
   * reuses a signed-out login wall. Never throws for an HTTP status: the
   * caller reads `status` / {@link isLoginWall}.
   */
  async get(url: string, accept = "text/html"): Promise<CachedResponse> {
    const tabroom = /tabroom\.com/.test(url)
    const withCookie = tabroom && this.signedIn
    const key = `${withCookie ? "auth" : "anon"} ${url}`
    const cached = await this.opts.cache?.get(key)
    if (cached) return cached
    const fetchImpl = this.opts.fetchImpl ?? fetch
    let last: unknown
    for (let attempt = 0; attempt < 4; attempt++) {
      await sleep(attempt === 0 ? (this.opts.delayMs ?? 500) : 2000 * 2 ** attempt)
      try {
        this.networkRequests++
        const res = await fetchImpl(url, {
          headers: {
            "User-Agent": TABROOM_USER_AGENT,
            "Accept-Language": "en-US,en;q=0.9",
            Accept: accept,
            ...(withCookie ? { Cookie: this.opts.cookie! } : {}),
          },
          redirect: "follow",
          signal: AbortSignal.timeout(45_000),
        })
        if ([429, 500, 502, 503, 504].includes(res.status)) {
          last = new Error(`HTTP ${res.status} for ${url}`)
          continue
        }
        const out: CachedResponse = { url, finalUrl: res.url || url, status: res.status, body: await res.text() }
        if (withCookie && url.startsWith(TABROOM_API) && (res.status === 401 || res.status === 403)) throw new TabroomSessionError(url, res.status)
        await this.opts.cache?.set(key, out)
        return out
      } catch (err) {
        if (err instanceof TabroomSessionError) throw err
        last = err
      }
    }
    throw last instanceof Error ? last : new Error(String(last))
  }

  /** GETs and parses JSON; `null` for a non-2xx answer or a body that is not JSON. */
  async json<T>(url: string): Promise<{ status: number; data: T | null }> {
    const res = await this.get(url, "application/json")
    if (res.status < 200 || res.status >= 300) return { status: res.status, data: null }
    try {
      return { status: res.status, data: JSON.parse(res.body) as T }
    } catch {
      return { status: res.status, data: null }
    }
  }
}

// ---------------------------------------------------------------------------
// Tournaments of a season
// ---------------------------------------------------------------------------

/** A tournament to read. */
export interface SeasonTournamentRef {
  id: string
  name: string
  /** `YYYY-MM-DD`, when known. */
  start: string | null
}

/** Season year (the year it ends in) → Extinction.GG file name, e.g. `HSPF2526.json`. */
export function extinctionSeasonFile(format: DebateFormat, season: number): string {
  return `${EXTINCTION_FORMAT_PREFIX[format]}${extinctionSeasonCode(season).replace("-", "")}.json`
}

/** The championship that closes a format's season, when the registry has it. */
export function championshipRef(format: HeadToHeadFormat, season: number): SeasonTournamentRef | null {
  if (format === "parli") return null
  const champ = SIDE_BIAS_CHAMPIONSHIPS[format === "college" ? "ndt" : "toc"][season]
  return champ ? { id: String(champ.tabroomId), name: champ.name, start: null } : null
}

/** Adds `extra` to `list` unless its id is there already. */
function withTournament(list: SeasonTournamentRef[], extra: SeasonTournamentRef | null): SeasonTournamentRef[] {
  return extra && !list.some((t) => t.id === extra.id) ? [...list, extra] : list
}

/** The season's tournaments for a format: the TOC bid list, a circuit calendar, plus the championship. */
export async function seasonTournaments(client: TabroomClient, format: HeadToHeadFormat, season: number): Promise<SeasonTournamentRef[]> {
  const championship = championshipRef(format, season)
  if (format === "college" || format === "parli") {
    const circuit = format === "college" ? NDT_CEDA_CIRCUIT_ID : NPDL_CIRCUIT_ID
    const res = await client.get(`${TABROOM_SITE}/index/circuit/calendar.mhtml?circuit_id=${circuit}&year=${season - 1}`)
    const { tournaments } = parseCircuitCalendar(res.body)
    const list = tournaments
      .filter((t) => !/^cancel/i.test(t.name))
      .map((t) => ({ id: t.id, name: t.name, start: t.start }))
    return withTournament(list, championship)
  }
  const ext = EXTINCTION_FORMAT[format]!
  const { data } = await client.json<BidsResponse>(`${EXTINCTION_BASE_URL}/bids/${extinctionSeasonFile(ext, season)}`)
  const list: SeasonTournamentRef[] = []
  for (const t of [...(data?.tournaments ?? []), ...(data?.pending ?? [])]) {
    const id = String(t.tabroomId ?? "").trim()
    if (/^\d+$/.test(id) && !list.some((x) => x.id === id)) list.push({ id, name: t.name, start: t.date || null })
  }
  return withTournament(list, championship)
}

// ---------------------------------------------------------------------------
// Events and rounds of a tournament
// ---------------------------------------------------------------------------

/** An event of `GET /rest/tourns/:id/invite` (public). */
export interface InviteEvent {
  id: number
  name: string
  abbr: string
  type?: string
}

const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()

const FORMAT_EVENT: Record<Exclude<HeadToHeadFormat, "parli">, RegExp> = {
  pf: /\b(public forum|pf|pfd|vpf)\b/,
  ld: /\b(lincoln douglas|lincoln|ld|vld)\b/,
  policy: /\b(policy|cx|vcx)\b/,
  college: /.*/,
}

/** Divisions below the top one, which a top team never enters. */
const LOWER_DIVISION = /\b(novice|nov|jv|junior varsity|middle school|ms|silver|bronze|spf|beginner|rookie)\b/

/** Other formats' events at a college policy tournament. */
const NOT_COLLEGE_POLICY = /\b(ld|lincoln douglas|pf|public forum|parli|parliamentary|ipda|nfa|bp|british)\b/

/**
 * The top-division events of a format at a tournament: debate events named
 * for the format (any policy event at a college tournament), without novice,
 * JV, middle school or second-tier divisions. Parli takes the NPDL's varsity
 * parli events.
 */
export function pickFormatEvents(format: HeadToHeadFormat, events: readonly InviteEvent[]): InviteEvent[] {
  if (format === "parli") return events.filter((e) => isVarsityParliEvent(`${e.name} ${e.abbr}`))
  return events.filter((e) => {
    if (e.type && e.type !== "debate") return false
    const label = norm(`${e.name} ${e.abbr}`)
    if (!FORMAT_EVENT[format].test(label) || LOWER_DIVISION.test(label)) return false
    return format !== "college" || !NOT_COLLEGE_POLICY.test(label)
  })
}

/** One pairing, by Tabroom entry code. */
export interface CodePairing {
  aff: string
  neg: string
  result: PairingResult
}

/** One round of a tournament's chosen events. */
export interface CodeRound {
  label: string
  elim: boolean
  roundId?: string
  pairings: CodePairing[]
}

/** What reading a tournament gave. */
export interface TournamentRead {
  ref: SeasonTournamentRef
  status: "ok" | "login" | "empty"
  /** Where its results came from. */
  results: "ballots" | "public"
  rounds: CodeRound[]
  /** Entry code → two-letter state, when the source lists one. */
  states?: Map<string, string>
  /** Entry code → debaters as listed (`"Dibya & Nambiar"`), when the source lists them. */
  names?: Map<string, string>
}

/** A round of `GET /rest/tourns/:id/rounds` (signed in). */
interface ApiRound {
  id: number
  name: number
  label?: string | null
  type?: string | null
  Event?: { id?: number; abbr?: string | null } | null
}

/** `GET /pages/invite/:id/:event/:round/results` (signed in), as far as it is read. */
export interface ApiResultsPage {
  Sections?: Record<
    string,
    {
      bye?: number | boolean | null
      Entries?: Record<string, { code?: string; side?: number | string | null; Ballots?: Record<string, { winloss?: string | null }> }>
    }
  >
}

/** Pairings of one results page: the two sides' codes and the ballot majority (unknown on a split or missing ballots). */
export function pairingsFromResults(page: ApiResultsPage): CodePairing[] {
  const out: CodePairing[] = []
  for (const section of Object.values(page.Sections ?? {})) {
    if (section.bye) continue
    const entries = Object.values(section.Entries ?? {})
    const aff = entries.find((e) => Number(e.side) === 1)
    const neg = entries.find((e) => Number(e.side) === 2)
    if (!aff?.code || !neg?.code) continue
    let affVotes = 0
    let negVotes = 0
    for (const id of new Set([...Object.keys(aff.Ballots ?? {}), ...Object.keys(neg.Ballots ?? {})])) {
      const a = aff.Ballots?.[id]?.winloss?.toUpperCase()
      const n = neg.Ballots?.[id]?.winloss?.toUpperCase()
      if ((a === "W" || n === "L") && a !== "L") affVotes++
      else if ((n === "W" || a === "L") && n !== "L") negVotes++
    }
    const result = affVotes > negVotes ? RESULT.aff : negVotes > affVotes ? RESULT.neg : RESULT.unknown
    out.push({ aff: aff.code.trim(), neg: neg.code.trim(), result })
  }
  return out
}

/** Reads a tournament's rounds from the signed-in API. */
async function readTournamentApi(client: TabroomClient, ref: SeasonTournamentRef, events: InviteEvent[]): Promise<TournamentRead> {
  const { status, data: apiRounds } = await client.json<ApiRound[]>(`${TABROOM_API}/rest/tourns/${ref.id}/rounds`)
  if (status === 401 || status === 403) return { ref, status: "login", results: "ballots", rounds: [] }
  const rounds: CodeRound[] = []
  for (const event of events) {
    for (const round of (apiRounds ?? []).filter((r) => r.Event?.id === event.id || r.Event?.abbr === event.abbr)) {
      const label = round.label?.trim() || `Round ${round.name}`
      const { data } = await client.json<ApiResultsPage>(
        `${TABROOM_API}/pages/invite/${ref.id}/${encodeURIComponent(event.abbr)}/${encodeURIComponent(String(round.name))}/results`,
      )
      const pairings = data ? pairingsFromResults(data) : []
      if (pairings.length) {
        rounds.push({ label, elim: round.type === "elim" || round.type === "final" || isElimLabel(label), roundId: String(round.id), pairings })
      }
    }
  }
  return { ref, status: rounds.length ? "ok" : "empty", results: "ballots", rounds }
}

/** Reads a tournament's public pairing pages, inferring elimination winners from advancement. */
async function readTournamentPublic(
  client: TabroomClient,
  format: HeadToHeadFormat,
  ref: SeasonTournamentRef,
  events: InviteEvent[] | null,
): Promise<TournamentRead> {
  const index = await client.get(postingsIndexUrl(ref.id))
  if (isLoginWall(index)) return { ref, status: "login", results: "public", rounds: [] }
  const ids = events ? new Set(events.map((e) => String(e.id))) : null
  const postings = parsePostingsIndex(index.body).filter((e) =>
    ids ? ids.has(e.id) : pickFormatEvents(format, [{ id: Number(e.id), name: e.name, abbr: "" }]).length > 0,
  )
  const rounds: CodeRound[] = []
  for (const event of postings) {
    const eventRounds: ParliRound[] = []
    for (const round of event.rounds) {
      const page = await client.get(roundPostingUrl(ref.id, round.id))
      if (isLoginWall(page)) continue
      const pairings = parsePairings(page.body)
      if (pairings.length) eventRounds.push({ id: round.id, label: round.label, elim: isElimLabel(round.label), pairings })
    }
    inferAdvancementResults(eventRounds)
    for (const r of eventRounds) {
      rounds.push({
        label: r.label,
        elim: r.elim,
        roundId: r.id,
        pairings: r.pairings.map((p) => ({
          aff: p.gov,
          neg: p.opp,
          result: p.winner === "gov" ? RESULT.affInferred : p.winner === "opp" ? RESULT.negInferred : RESULT.unknown,
        })),
      })
    }
  }
  return { ref, status: rounds.length ? "ok" : "empty", results: "public", rounds }
}

/**
 * Reads one tournament's rounds for a format: its events from the public
 * invite, then the API when signed in (falling back to the pages if the API
 * has nothing), else the public pages.
 */
export async function readTournament(client: TabroomClient, format: HeadToHeadFormat, ref: SeasonTournamentRef): Promise<TournamentRead> {
  const invite = await client.json<{ Events?: InviteEvent[] }>(`${TABROOM_API}/rest/tourns/${ref.id}/invite`)
  const events = invite.data?.Events ? pickFormatEvents(format, invite.data.Events) : null
  if (events && events.length === 0) return { ref, status: "empty", results: "public", rounds: [] }
  if (client.signedIn && events) {
    const read = await readTournamentApi(client, ref, events)
    if (read.status === "ok") return read
  }
  return readTournamentPublic(client, format, ref, events)
}

// ---------------------------------------------------------------------------
// Upstream history
// ---------------------------------------------------------------------------

/** A Tabroom `Location` (`"MA"`, `"TX/US"`) as a US state code, or `null`. */
export function locationState(location: string): string | null {
  return normalizeStateCode(location.split("/")[0] ?? "")
}

/** Upstream folder slugs' words that are acronyms, beyond the ones `tournamentLabel` knows. */
const UPSTREAM_ACRONYMS = new Set(["asu", "nyc", "fbk", "usna", "unlv", "ada", "drr", "olc", "bto", "dsds", "svudl", "hw", "usc"])

/** A folder slug as a tournament name: `"asu"` → `"ASU"`, `"barkley-forum"` → `"Barkley Forum"`. */
export function upstreamTournamentName(slug: string): string {
  return tournamentLabel(slug)
    .split(" ")
    .map((word) => (UPSTREAM_ACRONYMS.has(word.toLowerCase().replace(/\d+$/, "")) ? word.toUpperCase() : word))
    .join(" ")
}

/** One upstream tournament folder as a {@link TournamentRead} (rounds by entry code, winners from ballots). */
export function upstreamTournamentRead(tournament: TournamentCsvs, singles: boolean): TournamentRead {
  const rows = parseTournamentEntries(tournament.entries)
  const states = new Map<string, string>()
  const names = new Map<string, string>()
  for (const row of rows) {
    const state = locationState(row.location)
    if (state) states.set(row.code, state)
    names.set(row.code, row.entry)
  }
  const parsed = parseTournamentRounds(tournament, singles, (row) => row.code)
  const byRound = new Map<string, CodeRound>()
  for (const r of parsed) {
    const key = r.roundId ?? r.roundLabel ?? ""
    let round = byRound.get(key)
    if (!round) {
      round = { label: r.roundLabel ?? "", elim: r.elim, ...(r.roundId ? { roundId: r.roundId } : {}), pairings: [] }
      byRound.set(key, round)
    }
    round.pairings.push({ aff: r.aff, neg: r.neg, result: r.winner === r.aff ? RESULT.aff : r.winner === r.neg ? RESULT.neg : RESULT.unknown })
  }
  const rounds = [...byRound.values()]
  return {
    ref: { id: tournament.slug, name: upstreamTournamentName(tournament.slug), start: null },
    status: rounds.length ? "ok" : "empty",
    results: "ballots",
    rounds,
    states,
    names,
  }
}

// ---------------------------------------------------------------------------
// Ranking and team matching
// ---------------------------------------------------------------------------

/** A ranked team a code can match. */
export interface RankedTeam {
  key: string
  school: string
  name: string
  rank: number
  /** On the site's scale (Parli: points). */
  rating: number
  state: string | null
  /** `"Whitney Young BM"`, when the source has a code. */
  code: string | null
}

/** Maps Tabroom entry codes to ranked teams. */
export interface TeamMatcher {
  teams: RankedTeam[]
  /** The team an entry code (and, when known, its listed debaters) belongs to. */
  match(code: string, names?: string): RankedTeam | null
  rankedBy: string
}

const normCode = (code: string) => norm(code.normalize("NFKD").replace(/[\u0300-\u036f]/g, ""))

/** A matcher over Extinction.GG's season ranking: by code, then by debaters and school. */
export function extinctionMatcher(entries: readonly RankingEntry[]): TeamMatcher {
  const teams: RankedTeam[] = entries.map((e) => ({
    key: e.hash,
    school: e.school,
    name: e.name,
    rank: e.rank,
    rating: Math.round(e.adjustedRating * 10) / 10,
    state: null,
    code: e.teamCode ? `${e.school} ${e.teamCode}` : null,
  }))
  const byCode = new Map<string, RankedTeam[]>()
  const byNames = new Map<string, RankedTeam[]>()
  for (const team of teams) {
    if (team.code) byCode.set(normCode(team.code), [...(byCode.get(normCode(team.code)) ?? []), team])
    const names = debatersKey(team.name)
    if (names) byNames.set(names, [...(byNames.get(names) ?? []), team])
  }
  return {
    teams,
    rankedBy: "Extinction.GG Elo",
    match(code, names) {
      const hits = byCode.get(normCode(code)) ?? []
      if (hits.length === 1 && (!names || !hits[0].name || namesMatch(hits[0].name, names))) return hits[0]
      if (hits.length > 1 && names) {
        const exact = hits.filter((t) => namesMatch(t.name, names))
        if (exact.length === 1) return exact[0]
      }
      if (!names) return hits.length === 1 ? hits[0] : null
      const candidates = byNames.get(debatersKey(names)) ?? []
      const school = code.replace(/\s+\S{1,5}$/, "")
      const scored = candidates.map((t) => ({ t, s: schoolSimilarity(t.school, school) })).filter((x) => x.s >= 0.5)
      scored.sort((a, b) => b.s - a.s)
      if (scored.length === 1 || (scored.length > 1 && scored[0].s > scored[1].s)) return scored[0].t
      return null
    },
  }
}

/** Whether two `"Last & Last"` (or LD full name) spellings name the same debaters, by surname. */
function namesMatch(a: string, b: string): boolean {
  const surnames = (s: string) =>
    s
      .split("&")
      .map((n) => norm(n).split(" ").at(-1) ?? "")
      .filter(Boolean)
      .sort()
      .join("|")
  return debatersKey(a) === debatersKey(b) || surnames(a) === surnames(b)
}

/** Extinction.GG's season ranking, on the site's scale and in rank order. */
export async function extinctionSeasonRanking(client: TabroomClient, format: HeadToHeadFormat, season: number): Promise<RankingEntry[]> {
  const ext = EXTINCTION_FORMAT[format]
  if (!ext) return []
  const { data } = await client.json<RatingsResponse>(`${EXTINCTION_BASE_URL}/teams/${extinctionSeasonFile(ext, season)}`)
  if (!data) return []
  return rankBySiteRating(
    extinctionEntries(combineDebateData(ext, extinctionSeasonCode(season), data, null)).map(offsetEntryRatings),
  )
}

/** The Parli entry-code matching, passed in (see the CLI for why it is not imported here). */
export interface ParliCodeMatching {
  matchEntryCodes: typeof matchEntryCodes
  parliTeamId: typeof parliTeamId
}

/** A matcher over the NPDL's season points table (codes matched as the Parli graph does). */
export function npdlMatcher(rows: readonly NpdlRankingRow[], { matchEntryCodes, parliTeamId }: ParliCodeMatching): TeamMatcher {
  const ranked = [...rows].sort((a, b) => a.rank - b.rank)
  const teamOf = new Map<NpdlRankingRow, RankedTeam>(
    ranked.map((row) => [
      row,
      {
        key: parliTeamId(row),
        school: row.school,
        name: [row.debater1, row.debater2].filter(Boolean).join(" & "),
        rank: row.rank,
        rating: row.points,
        state: normalizeStateCode((row.region ?? "").slice(0, 2)),
        code: null,
      },
    ]),
  )
  const cache = new Map<string, RankedTeam | null>()
  return {
    teams: [...teamOf.values()],
    rankedBy: "NPDL points",
    match(code) {
      if (!cache.has(code)) {
        const row = matchEntryCodes(ranked, [code]).get(code)
        cache.set(code, row ? teamOf.get(row)! : null)
      }
      return cache.get(code)!
    },
  }
}

// ---------------------------------------------------------------------------
// Season file
// ---------------------------------------------------------------------------

/**
 * Builds a season file from what was read: every pairing between two of the
 * top {@link HEAD_TO_HEAD_TEAM_LIMIT} teams, the first read of a round winning
 * over a later read of the same round (sources are passed best first).
 */
export function buildSeasonFile(
  format: HeadToHeadFormat,
  season: number,
  matcher: TeamMatcher,
  reads: readonly TournamentRead[],
  meta: { fetchedAt: string; sources: string[]; tournamentsListed: number },
): HeadToHeadSeasonFile {
  const builder = new SeasonFileBuilder()
  const top = new Set(matcher.teams.filter((t) => t.rank <= HEAD_TO_HEAD_TEAM_LIMIT).map((t) => t.key))
  const coverage: SeasonCoverage = { tournaments: meta.tournamentsListed, synced: 0, loginRequired: 0, empty: 0, pairingsRead: 0 }
  const kinds = new Set<"ballots" | "public">()
  for (const read of reads) {
    if (read.status === "login") coverage.loginRequired++
    else if (read.status === "empty") coverage.empty++
    else coverage.synced++
    if (read.status !== "ok") continue
    kinds.add(read.results)
    const teamOf = (code: string) => {
      const team = matcher.match(code, read.names?.get(code))
      if (!team || !top.has(team.key)) return null
      builder.team(team.key, [team.school, team.name, team.rank, team.rating, team.state ?? read.states?.get(code) ?? ""])
      return team.key
    }
    for (const round of read.rounds) {
      for (const p of round.pairings) {
        coverage.pairingsRead++
        const aff = teamOf(p.aff)
        const neg = teamOf(p.neg)
        if (aff && neg) builder.pairing([read.ref.id, read.ref.name], round, aff, neg, p.result)
      }
    }
  }
  const results = kinds.size === 2 ? "mixed" : kinds.has("ballots") ? "ballots" : "public"
  return builder.build({ format, season, fetchedAt: meta.fetchedAt, results, rankedBy: matcher.rankedBy, sources: meta.sources, coverage })
}
