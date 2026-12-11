/**
 * @fileoverview Finds the opponent in each synced round and saves their page,
 * so the round can show both teams' speech docs ({@link findPairedRounds}
 * does the pairing when the profile is read).
 *
 * A round's opponent is free text (`Carrollton MG`). It is split into a school
 * and a team in each plausible way; the school is fuzzy-matched against that
 * caselist's schools — and, when the caller has them, against the schools in
 * the team rankings, whose spelling often matches what the wiki's authors
 * typed better than openCaselist's own — and the team against the school's
 * team pages by team code, initials or surnames. The opponent's page is then
 * saved like any other (rounds, cites, open-source paths), after which the
 * round pairs up with theirs.
 *
 * The admin panel drives this in small batches from the plan
 * ({@link planOpponentSync}), because each round costs a few openCaselist
 * requests and a Worker request can only make so many.
 *
 * @module lib/caselist/opponent-sync
 */

import { inArray } from "drizzle-orm"
import {
  type CaselistClient,
  type CaselistInfo,
  type CaselistSchool,
  matchCaselistSchool,
  matchCaselistTeam,
  rankedTeamLastNames,
  schoolMatchScore,
  teamDebaters,
} from "@debate-ai/research-evidence/src/caselist/caselist-api"
import type { getDBFromContext, getCorpusDBFromContext } from "@/lib/database/context"
import { chunkBoundParams } from "@/lib/database/bound-params"
import {
  caselistTeamPages,
  caselistTeamRounds,
  type CaselistTeamPageRow,
  type CaselistTeamRoundRow,
} from "@/lib/database/schema"
import { findPairedRounds, normalizeOpponentText, opponentSplits, teamTextMatches } from "./opponent-match"
import { ensureCaselistTeamTables, type FoundTeamPage, pendingFiles, savePage } from "./team-caselist-sync"

type Database = Awaited<ReturnType<typeof getDBFromContext>>

/** Rounds one {@link syncOpponentRounds} call resolves at most: each costs a few openCaselist requests. */
export const MAX_OPPONENT_BATCH = 4

/** Rounds a plan lists at most; the panel works through them in batches. */
const MAX_PLANNED_ROUNDS = 2000

async function loadRounds(db: Database, options: { pageIds?: string[]; roundIds?: number[] }) {
  const rounds: CaselistTeamRoundRow[] = []
  for (const chunk of chunkBoundParams(options.pageIds ?? [])) {
    rounds.push(...((await db.select().from(caselistTeamRounds).where(inArray(caselistTeamRounds.pageId, chunk))) as CaselistTeamRoundRow[]))
  }
  for (const chunk of chunkBoundParams(options.roundIds ?? [])) {
    rounds.push(...((await db.select().from(caselistTeamRounds).where(inArray(caselistTeamRounds.roundId, chunk))) as CaselistTeamRoundRow[]))
  }
  const pages: CaselistTeamPageRow[] = []
  for (const chunk of chunkBoundParams([...new Set(rounds.map((round) => round.pageId))])) {
    pages.push(...((await db.select().from(caselistTeamPages).where(inArray(caselistTeamPages.id, chunk))) as CaselistTeamPageRow[]))
  }
  return { rounds, pages }
}

/**
 * The rounds on these pages that name an opponent but have no counterpart
 * stored yet, newest first: the queue the panel works through.
 */
export async function planOpponentSync(db: Database, pageIds: string[]): Promise<number[]> {
  await ensureCaselistTeamTables(db)
  const { rounds, pages } = await loadRounds(db, { pageIds })
  const paired = await findPairedRounds(db, pages, rounds)
  return rounds
    .filter((round) => round.opponent?.trim() && !paired.has(round.roundId))
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
    .slice(0, MAX_PLANNED_ROUNDS)
    .map((round) => round.roundId)
}

/** The caselist school for the text the wiki used, directly or through the rankings' spelling of it. */
export function matchOpponentSchool(
  schools: CaselistSchool[],
  text: string,
  rankedSchools: readonly string[] = [],
): CaselistSchool | null {
  const direct = matchCaselistSchool(schools, text)
  if (direct) return direct
  let best: { name: string; score: number } | null = null
  for (const name of rankedSchools) {
    const score = schoolMatchScore({ name, display_name: name }, text)
    if (score > (best?.score ?? 0)) best = { name, score }
  }
  return best ? matchCaselistSchool(schools, best.name) : null
}

/** Finds the opponent's team page in one caselist, or null. */
export async function resolveOpponentPage(
  client: CaselistClient,
  caselist: CaselistInfo,
  opponent: string,
  options: { rankedSchools?: readonly string[]; schools?: (slug: string) => Promise<CaselistSchool[]> } = {},
): Promise<FoundTeamPage | null> {
  const schools = await (options.schools ?? ((slug) => client.schools(slug).catch(() => [])))(caselist.name)
  const normalized = normalizeOpponentText(opponent)
  for (const split of opponentSplits(normalized || opponent)) {
    const school = matchOpponentSchool(schools, split.schoolText, options.rankedSchools)
    if (!school) continue
    const teams = await client.teams(caselist.name, school.name).catch(() => [])
    const team = teams.find((entry) =>
      teamTextMatches(split.teamText, { teamName: entry.name, teamDisplayName: entry.display_name, debaters: teamDebaters(entry) }),
    )
    if (team) return { caselist, school, team }
    // Look through the school's teams by surname set / openCaselist code when
    // the free-text team half did not match a display name or initials.
    const bySurnames = matchCaselistTeam(teams, rankedTeamLastNames(split.teamText))
    if (bySurnames) return { caselist, school, team: bySurnames }
  }
  return null
}

/** What happened to one round: paired already, paired after saving the opponent, or why not. */
export interface OpponentRoundResult {
  roundId: number
  opponent: string | null
  status: "linked" | "saved" | "no-team" | "no-round"
  /** The opponent page found, when there was one. */
  pageId?: string
}

export interface OpponentSyncResult {
  results: OpponentRoundResult[]
  /** Open-source paths on the pages just saved whose file is not stored yet. */
  pendingFiles: string[]
}

function caselistInfoOf(page: CaselistTeamPageRow): CaselistInfo {
  return {
    caselist_id: 0,
    name: page.caselistSlug,
    display_name: page.caselistLabel,
    year: page.year,
    event: page.event,
    level: page.level,
    team_size: null,
    archived: true,
  }
}

/**
 * Finds and saves the opponent's page for each round, then reports whether the
 * round now pairs with theirs.
 *
 * @param roundIds - A batch from {@link planOpponentSync}.
 * @param options.rankedSchools - School names from the team rankings, to match the opponent's school by.
 */
export async function syncOpponentRounds(
  db: Database,
  client: CaselistClient,
  roundIds: number[],
  actor: string,
  options: { rankedSchools?: readonly string[]; now?: number } = {},
): Promise<OpponentSyncResult> {
  await ensureCaselistTeamTables(db)
  const { rounds, pages } = await loadRounds(db, { roundIds })
  const pageById = new Map(pages.map((page) => [page.id, page]))
  const now = options.now ?? Math.floor(Date.now() / 1000)
  const schoolLists = new Map<string, Promise<CaselistSchool[]>>()
  const schools = (slug: string) => {
    if (!schoolLists.has(slug)) schoolLists.set(slug, client.schools(slug).catch(() => []))
    return schoolLists.get(slug)!
  }

  const results: OpponentRoundResult[] = []
  const savedIds: string[] = []
  for (const round of rounds) {
    const page = pageById.get(round.pageId)
    const base = { roundId: round.roundId, opponent: round.opponent }
    if (!page || !round.opponent?.trim()) {
      results.push({ ...base, status: "no-team" })
      continue
    }
    if ((await findPairedRounds(db, [page], [round])).has(round.roundId)) {
      results.push({ ...base, status: "linked" })
      continue
    }

    const found = await resolveOpponentPage(client, caselistInfoOf(page), round.opponent, {
      rankedSchools: options.rankedSchools,
      schools,
    })
    if (!found) {
      results.push({ ...base, status: "no-team" })
      continue
    }
    const pageId = `${found.caselist.name}/${found.school.name}/${found.team.name}`
    const stored = (await loadPagesById(db, [pageId])).length > 0
    if (!stored) {
      await savePage(db, client, found, { lookupKey: "", actor, now })
      savedIds.push(pageId)
    }
    const linked = (await findPairedRounds(db, [page], [round])).has(round.roundId)
    results.push({ ...base, status: linked ? (stored ? "linked" : "saved") : "no-round", pageId })
  }
  return { results, pendingFiles: await pendingFiles(db, savedIds) }
}

async function loadPagesById(db: Database, ids: string[]): Promise<CaselistTeamPageRow[]> {
  return (await db.select().from(caselistTeamPages).where(inArray(caselistTeamPages.id, ids))) as CaselistTeamPageRow[]
}
