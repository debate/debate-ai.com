/**
 * @fileoverview Pairs a synced round with the other team's side of it, so a
 * round row can list both teams' speech docs.
 *
 * A caselist round names its opponent as free text — `Carrollton MG`, `Emory
 * Gannon Young` — and each team discloses its own docs on its own page. The
 * pairing therefore looks for a round on another synced page in the same
 * caselist that is the same tournament and round, on the opposite side, and
 * whose opponent text names our team (or whose page the opponent text names
 * from our side).
 *
 * The matching functions are pure; {@link findOpponentRounds} reads the
 * stored pages and rounds.
 *
 * @module lib/caselist/opponent-match
 */

import { and, eq, like, or, sql } from "drizzle-orm"
import {
  caselistSideLabel,
  openSourceFileName,
  schoolMatchScore,
} from "@debate-ai/research-evidence/src/caselist/caselist-api"
import type { getDBFromContext, getCorpusDBFromContext } from "@/lib/database/context"
import {
  caselistTeamPages,
  caselistTeamRounds,
  type CaselistTeamPageRow,
  type CaselistTeamRoundRow,
} from "@/lib/database/schema"
import { openSourceFileUrl, type TeamCaselistOpponentRound } from "./team-caselist"

type Database = Awaited<ReturnType<typeof getDBFromContext>>

const fold = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")

/** Drop leading vs/v./versus and parentheticals so splits see the school + team. */
export function normalizeOpponentText(opponent: string): string {
  return opponent
    .replace(/^\s*(?:vs\.?|v\.?|versus)\s+/i, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** School filler words that wiki authors often tuck into the school half. */
const SCHOOL_FILLER = /\b(?:the|hs|high|school|schools|prep|preparatory|academy)\b/gi

/** The part of a stored page that names a team. */
export interface TeamPageNames {
  schoolName: string
  schoolDisplayName: string
  teamName: string
  teamDisplayName: string
  debaters: string[]
}

/** One way to read an opponent string: its leading words are the school, the rest the team. */
export interface OpponentSplit {
  schoolText: string
  teamText: string
}

/**
 * Every way to split `Carrollton MG` or `Strake Jesuit Ma Go` into a school
 * and a team, the shortest team part first (`MG` is the team, not `Jesuit MG`).
 * Also yields school halves with HS/prep filler stripped so "Carrollton HS MG"
 * still matches Carrollton.
 */
export function opponentSplits(opponent: string): OpponentSplit[] {
  const words = normalizeOpponentText(opponent)
    .replace(/[&/,]|\band\b/gi, " ")
    .split(/\s+/)
    .filter(Boolean)
  const splits: OpponentSplit[] = []
  const seen = new Set<string>()
  const push = (schoolText: string, teamText: string) => {
    const school = schoolText.replace(/\s+/g, " ").trim()
    const team = teamText.replace(/\s+/g, " ").trim()
    if (!school || !team) return
    const key = `${fold(school)}|${fold(team)}`
    if (seen.has(key)) return
    seen.add(key)
    splits.push({ schoolText: school, teamText: team })
  }
  // Up to four trailing words as the team half (codes, two surnames, "Ma Go").
  for (let teamWords = 1; teamWords <= Math.min(4, words.length - 1); teamWords++) {
    const schoolWords = words.slice(0, words.length - teamWords)
    const teamWordsList = words.slice(words.length - teamWords)
    push(schoolWords.join(" "), teamWordsList.join(" "))
    const strippedSchool = schoolWords.join(" ").replace(SCHOOL_FILLER, " ")
    if (fold(strippedSchool) !== fold(schoolWords.join(" "))) {
      push(strippedSchool, teamWordsList.join(" "))
    }
  }
  return splits
}

function initials(debaters: string[]): string[] {
  const letters = debaters.map((name) => fold(name).slice(0, 1)).filter(Boolean)
  if (letters.length === 0) return []
  return [letters.join(""), [...letters].reverse().join("")]
}

/** Team codes openCaselist builds from surnames (`MaGu`, `MG`, and reverses). */
function teamCodesFromSurnames(surnames: string[]): Set<string> {
  const codes = new Set<string>()
  if (surnames.length === 0) return codes
  codes.add(surnames.map((name) => name.slice(0, 2)).join(""))
  codes.add([...surnames].reverse().map((name) => name.slice(0, 2)).join(""))
  if (surnames.length > 1) {
    for (const order of [surnames, [...surnames].reverse()]) {
      codes.add(order.map((name) => name.slice(0, 1)).join(""))
    }
  }
  return codes
}

/** Whether `teamText` (`MG`, `MaGo`, `Mathur Gupta`, `Gupta`) is the team on `page`. */
export function teamTextMatches(teamText: string, page: Pick<TeamPageNames, "teamName" | "teamDisplayName" | "debaters">): boolean {
  const text = fold(teamText)
  if (!text) return false
  const teamName = fold(page.teamName)
  const teamNameBare = teamName.replace(/\d+$/, "")
  const teamDisplay = fold(page.teamDisplayName)
  if (text === teamName || text === teamDisplay || text === teamNameBare) return true
  // "Carrollton MaGu" / school-prefixed display still names this team code.
  if (teamNameBare && text.endsWith(teamNameBare) && text.length > teamNameBare.length) return true
  if (page.debaters.length > 1 && initials(page.debaters).includes(text)) return true

  const surnames = page.debaters.map(fold).filter(Boolean)
  const words = teamText
    .split(/[^A-Za-z\u00C0-\u024F]+/)
    .map(fold)
    .filter((word) => word.length >= 2)
  if (surnames.length > 0 && words.length > 0) {
    const named = (word: string) =>
      surnames.some((name) => name === word || (word.length >= 3 && name.startsWith(word)))
    if (words.every(named)) return true
    if (surnames.every((name) => words.some((word) => name === word || (word.length >= 3 && name.startsWith(word))))) {
      return true
    }
  }
  if (surnames.length > 0 && teamCodesFromSurnames(surnames).has(text)) return true
  if (words.length === 1 && surnames.includes(words[0]!)) return true
  return false
}

/** Whether an opponent string names the team on `page`: its school, then its debaters. */
export function opponentNamesPage(opponent: string | null | undefined, page: TeamPageNames): boolean {
  if (!opponent?.trim()) return false
  const normalized = normalizeOpponentText(opponent)
  if (!normalized) return false
  const folded = fold(normalized)
  // Whole-string hits: display name or "School Code" as the wiki typed it.
  if (
    folded === fold(page.teamDisplayName) ||
    folded === fold(`${page.schoolDisplayName} ${page.teamName}`) ||
    folded === fold(`${page.schoolName} ${page.teamName}`) ||
    folded === fold(`${page.schoolDisplayName} ${page.teamDisplayName}`)
  ) {
    return true
  }
  const school = { name: page.schoolName, display_name: page.schoolDisplayName }
  return opponentSplits(normalized).some(
    (split) => schoolMatchScore(school, split.schoolText) > 0 && teamTextMatches(split.teamText, page),
  )
}

const TOURNAMENT_NOISE = /\b(?:19|20)\d{2}\b|\b(?:the|annual|invitational|invite|tournament|classic|championships?|round|rd)\b/gi

/** A tournament name boiled down to what identifies it, for comparing two teams' spellings. */
export function tournamentKey(name: string): string {
  return fold(name.replace(TOURNAMENT_NOISE, " "))
}

/** Whether two {@link tournamentKey}s are the same tournament: equal, or one a part of the other. */
export function tournamentKeysMatch(left: string, right: string): boolean {
  if (!left || !right) return false
  if (left === right) return true
  const [short, long] = left.length <= right.length ? [left, right] : [right, left]
  return short.length >= 4 && long.includes(short)
}

/** Whether two teams' spellings of a tournament name are the same tournament. */
export function sameTournament(a: string, b: string): boolean {
  return tournamentKeysMatch(tournamentKey(a), tournamentKey(b))
}

/** Words of a tournament name to search the database by. */
function tournamentSearchWords(name: string): string[] {
  return name
    .replace(TOURNAMENT_NOISE, " ")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 4)
    .slice(0, 3)
}

export const oppositeSide = (side: string) => (side.toUpperCase() === "A" ? "N" : side.toUpperCase() === "N" ? "A" : "")

const namesOfPage = new WeakMap<CaselistTeamPageRow, TeamPageNames>()

const pageNames = (page: CaselistTeamPageRow): TeamPageNames => {
  let names = namesOfPage.get(page)
  if (!names) {
    names = {
      schoolName: page.schoolName,
      schoolDisplayName: page.schoolDisplayName,
      teamName: page.teamName,
      teamDisplayName: page.teamDisplayName,
      debaters: parseDebaters(page.debaters),
    }
    namesOfPage.set(page, names)
  }
  return names
}

function parseDebaters(json: string): string[] {
  try {
    const value = JSON.parse(json) as unknown
    return Array.isArray(value) ? value.map(String) : []
  } catch {
    return []
  }
}

/** Which team's wiki entry named the other: both, only theirs (naming us), or only ours (naming them). */
export type PairedBy = "both" | "theirs" | "ours"

/** A stored round of another team that is the other side of one of ours. */
export interface PairedRound {
  round: CaselistTeamRoundRow
  page: CaselistTeamPageRow
  matchedBy?: PairedBy
}

/** Pairs one round with its candidates; the best match, or null. */
export function pairRound(
  own: { round: CaselistTeamRoundRow; page: CaselistTeamPageRow },
  candidates: PairedRound[],
): PairedRound | null {
  const ownNames = pageNames(own.page)
  const wantedSide = oppositeSide(own.round.side)
  let best: { pair: PairedRound; score: number } | null = null
  for (const candidate of candidates) {
    if (candidate.page.id === own.page.id) continue
    if (fold(candidate.round.round) !== fold(own.round.round)) continue
    if (!sameTournament(candidate.round.tournament, own.round.tournament)) continue
    if (wantedSide && candidate.round.side && candidate.round.side.toUpperCase() !== wantedSide) continue
    const theyNameUs = opponentNamesPage(candidate.round.opponent, ownNames)
    const weNameThem = opponentNamesPage(own.round.opponent, pageNames(candidate.page))
    if (!theyNameUs && !weNameThem) continue
    const score = (theyNameUs ? 2 : 0) + (weNameThem ? 2 : 0) + (candidate.round.documentId !== null ? 1 : 0)
    if (!best || score > best.score) {
      best = { pair: { ...candidate, matchedBy: theyNameUs && weNameThem ? "both" : theyNameUs ? "theirs" : "ours" }, score }
    }
  }
  return best?.pair ?? null
}

/** The stored rounds, in the caselists and tournaments of `rounds`, that might be the other side of one. */
async function candidateRounds(
  db: Database,
  own: { round: CaselistTeamRoundRow; page: CaselistTeamPageRow }[],
): Promise<Map<string, PairedRound[]>> {
  const bySlug = new Map<string, Set<string>>()
  for (const { round, page } of own) {
    if (!round.tournament) continue
    const words = bySlug.get(page.caselistSlug) ?? new Set<string>()
    for (const word of tournamentSearchWords(round.tournament)) words.add(word)
    bySlug.set(page.caselistSlug, words)
  }
  const result = new Map<string, PairedRound[]>()
  for (const [slug, words] of bySlug) {
    const list = [...words]
    const found: PairedRound[] = []
    for (let index = 0; index < list.length; index += 20) {
      const rows = (await db
        .select({ round: caselistTeamRounds, page: caselistTeamPages })
        .from(caselistTeamRounds)
        .innerJoin(caselistTeamPages, eq(caselistTeamPages.id, caselistTeamRounds.pageId))
        .where(
          and(
            eq(caselistTeamPages.caselistSlug, slug),
            or(...list.slice(index, index + 20).map((word) => like(sql`lower(${caselistTeamRounds.tournament})`, `%${word}%`))),
          ),
        )) as PairedRound[]
      found.push(...rows)
    }
    result.set(slug, found)
  }
  return result
}

/**
 * The other side of each round, by `round_id`, for rounds on stored pages.
 * Rounds with no stored counterpart are left out.
 */
export async function findPairedRounds(
  db: Database,
  pages: CaselistTeamPageRow[],
  rounds: CaselistTeamRoundRow[],
): Promise<Map<number, PairedRound>> {
  const pageById = new Map(pages.map((page) => [page.id, page]))
  const own = rounds
    .filter((round) => round.opponent?.trim() && pageById.has(round.pageId))
    .map((round) => ({ round, page: pageById.get(round.pageId)! }))
  const pool = await candidateRounds(db, own)
  const paired = new Map<number, PairedRound>()
  for (const entry of own) {
    const match = pairRound(entry, pool.get(entry.page.caselistSlug) ?? [])
    if (match) paired.set(entry.round.roundId, match)
  }
  return paired
}

/** Shapes a paired round for the profile: who the opponent is and their disclosed docs. */
export function shapeOpponentRound(
  pair: PairedRound,
  openSourceTextUrl: (path: string) => string,
  isOpenSourcePath: (path: string) => boolean,
): TeamCaselistOpponentRound {
  const { round, page } = pair
  const path = round.opensource && isOpenSourcePath(round.opensource) ? round.opensource : null
  return {
    roundId: round.roundId,
    school: page.schoolDisplayName,
    team: page.teamDisplayName,
    debaters: parseDebaters(page.debaters),
    side: round.side,
    sideLabel: caselistSideLabel(round.side, page.event),
    report: round.report?.trim() || null,
    judge: round.judge?.trim() || null,
    namedUs: round.opponent?.trim() || null,
    matchedBy: pair.matchedBy ?? "both",
    pageUrl: page.pageUrl,
    file: path
      ? {
          path,
          name: openSourceFileName(path),
          url: openSourceFileUrl(path),
          ...(round.documentId !== null ? { stored: true, textUrl: openSourceTextUrl(path) } : {}),
        }
      : null,
  }
}
