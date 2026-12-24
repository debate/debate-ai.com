/**
 * @fileoverview High school policy tournament archive (the3nr, 1982-83 to
 * 2014-15): turns the raw tournament file (`data/hs-tournament-archive.json`)
 * into one row per team per tournament — prelim record, elim finish and
 * speaker awards — so the rows can be stored in D1 and shown as one line
 * per tournament on team pages and the rankings explorer.
 *
 * Raw shape, one object per tournament division:
 * - `y`: two-digit season START year (`9` = 2009-10, `99` = 1999-2000).
 * - `d`: division, `v` varsity, `j` JV, `n` novice.
 * - `n`: tournament name.
 * - `p`: prelim standings, best first: `[school + code, "A & B", wins, points]`.
 * - `e`: elim rounds: `[round, winner, loser, decision?]`, round one of
 *   `D` (double-octas), `O`, `Q`, `S`, `F` or `eli` (an unnamed elim).
 * - `s`: speaker results, best first: `[name, points, team?]`.
 *
 * The file is hand-scraped, so every field is cleaned defensively: wins must
 * be a whole number 0-12, a decision or ballot note pasted into a team name
 * is cut off, and elim-only teams borrow their debaters from a same-code
 * entry of the same school that season.
 * @module history/hs-tournament-archive
 */

import { entryLastNames } from "../team-lookup"
import { profileSlug, schoolHandle, teamHandleSchool } from "../leaderboard/profile/rankingProfileHelpers"

/** One raw tournament division as the archive file stores it. */
export interface RawHsArchiveTournament {
  y: number
  d: string
  n: string
  p?: unknown[][]
  e?: unknown[][]
  s?: unknown[][]
}

/** Division of an archived tournament. */
export type HsArchiveDivision = "Varsity" | "JV" | "Novice"

/** One tournament division, cleaned. */
export interface HsArchiveTournament {
  /** Stable id: season, division and name slug (`2010-varsity-glenbrooks`). */
  id: string
  /** Season ENDING year, as the rest of the site keys seasons (2009-10 → 2010). */
  year: number
  division: HsArchiveDivision
  name: string
  /** Prelim rounds, estimated from the most wins and the points totals; `null` when unknown. */
  rounds: number | null
  /** Teams entered (prelim standings, or elim teams when there are none). */
  teams: number
}

/** A speaker award one debater of a team won at a tournament. */
export interface HsArchiveSpeaker {
  name: string
  /** 1-based place among the tournament's speakers. */
  rank: number
}

/** One team's result at one tournament division. */
export interface HsArchiveEntry {
  tournamentId: string
  /** Order within the tournament: prelim standing, then elim-only teams. */
  position: number
  year: number
  division: HsArchiveDivision
  tournament: string
  /** School as the archive spells it, without codes, state tags or "High School". */
  school: string
  /** The school's `@handle` (`schoolHandle`). */
  schoolKey: string
  /** Team code (`HS` in "Alpharetta HS"), when the archive gives one. */
  code: string | null
  /** "Alan Hesu & Priya Sharma", when known. */
  debaters: string | null
  /** The team's `@handle` (school plus sorted last names, or school plus code), `null` when neither is known. */
  handle: string | null
  wins: number | null
  losses: number | null
  /** Prelim points total, when given. */
  points: number | null
  /** Place in the prelim standings (1 = top seed), when the team had prelims. */
  seed: number | null
  /** Elim finish: Champion, Finalist, Semifinalist, ...; `null` for no elims. */
  elim: string | null
  /** Speaker awards the team's debaters won here, best first. */
  speakers: HsArchiveSpeaker[]
}

/** Every archived tournament and every team's line, cleaned. */
export interface HsArchive {
  tournaments: HsArchiveTournament[]
  entries: HsArchiveEntry[]
}

/** Places that count as a speaker award when the tournament lists every speaker. */
export const HS_ARCHIVE_SPEAKER_AWARD_PLACES = 10

/** A speaker list this short is the awards list itself, so every place counts. */
const SHORT_SPEAKER_LIST = 25

/** Typical points per prelim round for a two-person team (2 × ~28.3). */
const TEAM_POINTS_PER_ROUND = 56.5

const DIVISIONS: Record<string, HsArchiveDivision> = { v: "Varsity", j: "JV", n: "Novice" }

/** Elim rounds, earliest first; `eli` (unnamed) sorts before all of them. */
const ELIM_ORDER: Record<string, number> = { eli: 0, D: 1, O: 2, Q: 3, S: 4, F: 5 }

/** Finish of a team that LOST in the round. */
const LOST_IN: Record<number, string> = {
  0: "Elims",
  1: "Double-octafinalist",
  2: "Octafinalist",
  3: "Quarterfinalist",
  4: "Semifinalist",
  5: "Finalist",
}

/** Elim finishes, shallowest first. */
const FINISH_DEPTH = ["Elims", ...Object.values(LOST_IN).slice(1), "Champion"]

/** Season ending year from the archive's two-digit start year. */
export function hsArchiveSeasonYear(y: number): number {
  const start = y >= 50 ? 1900 + y : 2000 + y
  return start + 1
}

/** Tournament name without "NNth Annual" and a trailing "Results". */
export function cleanHsArchiveTournamentName(name: string): string {
  const cleaned = (name ?? "")
    .replace(/\s+/g, " ")
    .replace(/^\d+(?:st|nd|rd|th)\s+annual\s+/i, "")
    .replace(/\s+results$/i, "")
    .trim()
  if (!cleaned) return "Tournament"
  // An all-caps name ("ELK GROVE POLICY DEBATE") reads better in title case.
  return cleaned === cleaned.toUpperCase() && /[A-Z]{4}/.test(cleaned)
    ? cleaned.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())
    : cleaned
}

/** A team label with pasted seeds, decisions or ballot notes cut off. */
export function cleanHsArchiveTeamLabel(label: unknown): string {
  let text = String(label ?? "")
    .replace(/^[A-Z]?@?\d+\.\s*/, "")
    .replace(/\s*\(?\s*\d+-\d+\b.*$/, "")
    .replace(/\s*\((?:aff|neg|-?eg)\.?\)/gi, "")
    .replace(/\s+on$/i, "")
    .replace(/\s*\S*\/.*$/, "")
    .replace(/\s*\([^)]*,.*$/, "")
    .replace(/\*/g, "")
    .replace(/\s+/g, " ")
    .trim()
  // A pasted judge list ("Pace Academy LS Feinberg, Amy Schultz, ...") keeps the team.
  if (text.includes(",")) text = text.slice(0, text.indexOf(",")).split(" ").slice(0, -1).join(" ")
  return text.trim()
}

/** Whether a word is a team code (`HS`, `BuTa`, `kb`) rather than part of a school name. */
function isTeamCode(word: string): boolean {
  if (!/^[A-Za-z]{1,4}$/.test(word)) return false
  if (word === word.toUpperCase()) return true
  // Two initials written as surname starts: "BuTa", "BoTu".
  if (/^[A-Z][a-z]?[A-Z][a-z]?$/.test(word)) return true
  // Two initials typed in title case: "Sk" (not an abbreviation like "St").
  if (/^[A-Z][a-z]$/.test(word) && !NOT_CODES.has(word)) return true
  // Lowercase initials: "kb".
  return word === word.toLowerCase() && word.length <= 3
}

/** Short title-case words that are part of a school name, not a code. */
const NOT_CODES = new Set(["St", "Mt", "Ft", "Of", "De", "La", "Le", "El"])

/** Words dropped from the end of a school name so spellings of one school group together. */
const SCHOOL_SUFFIX = /\s+(?:senior\s+high\s+school|high\s+school|senior\s+high|high|h\.\s?s\.|hs|schools?)$/i

/** School name for grouping: no state tag, no "High School" ("Rowland Hall (UT)" → "Rowland Hall"). */
export function cleanHsArchiveSchool(school: string): string {
  let name = (school ?? "").replace(/\s*\([A-Z]{2}\)\s*/g, " ").replace(/\s+/g, " ").trim()
  for (let i = 0; i < 2; i += 1) {
    const stripped = name.replace(SCHOOL_SUFFIX, "").trim()
    if (!stripped || stripped === name) break
    name = stripped
  }
  return name
}

/** School and code from an archive team label ("Westminster Schools BH" → Westminster, BH). */
export function splitHsArchiveTeamLabel(label: string): { school: string; code: string | null } {
  const words = cleanHsArchiveTeamLabel(label).split(" ").filter(Boolean)
  if (words.length > 1 && isTeamCode(words[words.length - 1])) {
    return { school: cleanHsArchiveSchool(words.slice(0, -1).join(" ")), code: words[words.length - 1].toUpperCase() }
  }
  return { school: cleanHsArchiveSchool(words.join(" ")), code: null }
}

/** A debater's name without a class year ("Alvin Zhang '16" → "Alvin Zhang"). */
function cleanPersonName(name: string): string {
  return name
    .replace(/\s+'\d{2}\b/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

/** "A & B" with class years and pasted numbers removed; `null` when no name is left. */
export function cleanHsArchiveDebaters(text: unknown): string | null {
  if (typeof text !== "string") return null
  const names = text
    .replace(/\s+\d.*$/, "")
    .split(/\s*&\s*/)
    .map(cleanPersonName)
    .filter((name) => /[A-Za-z]{2}/.test(name))
  return names.length ? names.join(" & ") : null
}

/** The `@handle` an archive team gets: school plus its debaters' last names, alphabetical. */
export function hsArchiveTeamHandle(school: string, debaters: string): string {
  const names = [...entryLastNames(debaters)].sort()
  return profileSlug(`${teamHandleSchool(school)} ${names.join(" ")}`)
}

/** The `@handle` a team known only by its code gets: school plus code (`westminster-at`). */
export function hsArchiveCodeHandle(school: string, code: string): string {
  return profileSlug(`${teamHandleSchool(school)} ${code}`)
}

const nameKey = (name: string) => cleanPersonName(name).toLowerCase()

function slugOf(text: string): string {
  return profileSlug(text) || "tournament"
}

interface Draft {
  label: string
  school: string
  code: string | null
  debaters: string | null
  wins: number | null
  points: number | null
  seed: number | null
  elim: string | null
}

/** Wins and points from a prelim row's numeric fields, ignoring values that can't be either. */
function prelimNumbers(row: readonly unknown[]): { wins: number | null; points: number | null } {
  let wins: number | null = null
  let points: number | null = null
  for (const value of row.slice(2)) {
    if (typeof value !== "number" || !Number.isFinite(value)) continue
    if (wins === null && points === null && Number.isInteger(value) && value >= 0 && value <= 12) wins = value
    else if (points === null && value > 12 && value < 2000) points = value
  }
  return { wins, points }
}

/** Prelim rounds: the points total's round count when it agrees with the most wins, else the most wins. */
function estimateRounds(drafts: readonly Draft[]): number | null {
  const wins = drafts.map((d) => d.wins).filter((w): w is number => w !== null)
  if (wins.length === 0) return null
  const most = Math.max(...wins)
  const points = drafts
    .map((d) => d.points)
    .filter((p): p is number => p !== null && p > 50)
    .sort((a, b) => a - b)
  if (points.length >= 3) {
    const median = points[Math.floor(points.length / 2)]
    const estimate = Math.round(median / TEAM_POINTS_PER_ROUND)
    if (estimate >= most && estimate <= most + 2 && estimate > 0) return estimate
  }
  return most > 0 ? most : null
}

/** Each elim team's finish, keyed by its cleaned label. */
function elimFinishes(rows: readonly unknown[][]): Map<string, string> {
  const lost = new Map<string, number>()
  const won = new Map<string, number>()
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 3) continue
    const order = ELIM_ORDER[String(row[0])]
    if (order === undefined) continue
    const winner = cleanHsArchiveTeamLabel(row[1])
    const loser = cleanHsArchiveTeamLabel(row[2])
    if (winner) won.set(winner, Math.max(won.get(winner) ?? -1, order))
    if (loser) lost.set(loser, Math.max(lost.get(loser) ?? -1, order))
  }
  const finishes = new Map<string, string>()
  for (const [team, order] of lost) finishes.set(team, LOST_IN[order])
  for (const [team, order] of won) {
    if (finishes.has(team)) continue
    // Never lost: won the final, or the archive stops after the last round it won.
    finishes.set(team, order >= ELIM_ORDER.F ? "Champion" : LOST_IN[Math.max(order + 1, ELIM_ORDER.Q)] ?? "Elims")
  }
  return finishes
}

/**
 * Cleans the raw archive into tournaments and per-team lines.
 *
 * @param raw - The parsed `data/hs-tournament-archive.json`.
 */
export function normalizeHsArchive(raw: readonly RawHsArchiveTournament[]): HsArchive {
  const tournaments: HsArchiveTournament[] = []
  const entries: HsArchiveEntry[] = []
  const usedIds = new Set<string>()
  // (season, school, code) → debaters, so elim-only teams can be named.
  const codeNames = new Map<string, string>()

  // Every debater named in a pair ("A & B"), so an elim "team" that is a person is skipped.
  const people = new Set<string>()
  for (const item of Array.isArray(raw) ? raw : []) {
    for (const row of Array.isArray(item?.p) ? item.p : []) {
      const text = Array.isArray(row) ? row[1] : null
      if (typeof text !== "string" || !text.includes("&")) continue
      for (const name of text.split(/\s*&\s*/)) people.add(cleanPersonName(name).toLowerCase())
    }
  }

  const pending: Array<{ tournament: HsArchiveTournament; drafts: Draft[]; speakers: unknown[][] }> = []

  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== "object" || typeof item.y !== "number") continue
    const year = hsArchiveSeasonYear(item.y)
    const division = DIVISIONS[item.d] ?? "Varsity"
    const name = cleanHsArchiveTournamentName(item.n)
    let id = `${year}-${division.toLowerCase()}-${slugOf(name)}`
    for (let n = 2; usedIds.has(id); n += 1) id = `${year}-${division.toLowerCase()}-${slugOf(name)}-${n}`
    usedIds.add(id)

    const drafts: Draft[] = []
    const byLabel = new Map<string, Draft>()
    // School + code, so "Westminster CK" in the bracket finds "Westminster Schools CK".
    const byTeam = new Map<string, Draft>()
    for (const row of Array.isArray(item.p) ? item.p : []) {
      if (!Array.isArray(row) || row.length < 2) continue
      const label = cleanHsArchiveTeamLabel(row[0])
      if (!label || byLabel.has(label)) continue
      const { school, code } = splitHsArchiveTeamLabel(label)
      if (!school) continue
      const { wins, points } = prelimNumbers(row)
      const draft: Draft = {
        label,
        school,
        code,
        debaters: cleanHsArchiveDebaters(row[1]),
        wins,
        points,
        seed: null,
        elim: null,
      }
      drafts.push(draft)
      byLabel.set(label, draft)
      if (code) byTeam.set(`${schoolHandle(school)}|${code}`, draft)
    }
    drafts.forEach((draft, i) => {
      if (draft.wins !== null) draft.seed = i + 1
    })

    const finishes = elimFinishes(Array.isArray(item.e) ? item.e : [])
    for (const [label, finish] of finishes) {
      const { school, code } = splitHsArchiveTeamLabel(label)
      let draft = byLabel.get(label) ?? (code ? byTeam.get(`${schoolHandle(school)}|${code}`) : undefined)
      if (!draft) {
        // Some elim brackets list a debater instead of a team.
        if (!school || people.has(school.toLowerCase())) continue
        draft = { label, school, code, debaters: null, wins: null, points: null, seed: null, elim: null }
        drafts.push(draft)
        byLabel.set(label, draft)
        if (code) byTeam.set(`${schoolHandle(school)}|${code}`, draft)
      }
      // A team spelled two ways in one bracket keeps its deeper finish.
      if (!draft.elim || FINISH_DEPTH.indexOf(finish) > FINISH_DEPTH.indexOf(draft.elim)) draft.elim = finish
    }

    for (const draft of drafts) {
      if (draft.debaters && draft.code) {
        const key = `${year}|${schoolHandle(draft.school)}|${draft.code}`
        if (!codeNames.has(key)) codeNames.set(key, draft.debaters)
      }
    }

    const tournament: HsArchiveTournament = {
      id,
      year,
      division,
      name,
      rounds: estimateRounds(drafts),
      teams: drafts.length,
    }
    tournaments.push(tournament)
    pending.push({ tournament, drafts, speakers: Array.isArray(item.s) ? item.s : [] })
  }

  for (const { tournament, drafts, speakers } of pending) {
    // Speaker places, keyed by the debater's name.
    const places = new Map<string, number>()
    const awardCut = speakers.length <= SHORT_SPEAKER_LIST ? speakers.length : HS_ARCHIVE_SPEAKER_AWARD_PLACES
    speakers.forEach((row, i) => {
      if (!Array.isArray(row) || typeof row[0] !== "string" || i >= awardCut) return
      const key = nameKey(row[0])
      if (key && !places.has(key)) places.set(key, i + 1)
    })

    drafts.forEach((draft, i) => {
      const schoolKey = schoolHandle(draft.school)
      const debaters =
        draft.debaters ?? (draft.code ? codeNames.get(`${tournament.year}|${schoolKey}|${draft.code}`) ?? null : null)
      const handle = debaters
        ? hsArchiveTeamHandle(draft.school, debaters)
        : draft.code
          ? hsArchiveCodeHandle(draft.school, draft.code)
          : null
      const awards: HsArchiveSpeaker[] = []
      for (const person of debaters ? debaters.split(" & ") : []) {
        const rank = places.get(nameKey(person))
        if (rank) awards.push({ name: person, rank })
      }
      awards.sort((a, b) => a.rank - b.rank)
      const rounds = tournament.rounds
      const losses = draft.wins !== null && rounds !== null && draft.wins <= rounds ? rounds - draft.wins : null
      entries.push({
        tournamentId: tournament.id,
        position: i + 1,
        year: tournament.year,
        division: tournament.division,
        tournament: tournament.name,
        school: draft.school,
        schoolKey,
        code: draft.code,
        debaters,
        handle,
        wins: draft.wins,
        losses,
        points: draft.points,
        seed: draft.seed,
        elim: draft.elim,
        speakers: awards,
      })
    })
  }

  return { tournaments, entries }
}

/** "1st", "2nd", "3rd", "11th". */
export function ordinal(n: number): string {
  const mod100 = n % 100
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`
}

/** The fields one record line needs. */
export type HsArchiveRecordFields = Pick<HsArchiveEntry, "wins" | "losses" | "elim" | "speakers">

/**
 * A team's result at one tournament in one line: "5-1 · Quarterfinalist ·
 * 3rd speaker (Alex Kong)". A record without a round count shows "5 wins".
 */
export function hsArchiveRecordLine(entry: HsArchiveRecordFields): string {
  const parts: string[] = []
  if (entry.wins !== null && entry.losses !== null) parts.push(`${entry.wins}-${entry.losses}`)
  else if (entry.wins !== null) parts.push(`${entry.wins} win${entry.wins === 1 ? "" : "s"}`)
  if (entry.elim) parts.push(entry.elim)
  else if (entry.wins !== null) parts.push("Prelims")
  for (const speaker of entry.speakers) parts.push(`${ordinal(speaker.rank)} speaker (${speaker.name})`)
  return parts.join(" · ") || "Entered"
}
