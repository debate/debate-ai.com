/**
 * @fileoverview How many synced caselist rounds have their other side stored,
 * for the admin panel's "Opponent coverage" card.
 *
 * Pairing is computed when a profile is read ({@link findPairedRounds}), so
 * there is nothing to "rematch": checking coverage re-runs the same pairing
 * over a whole caselist, in memory, and reports what it finds. The rounds
 * that name an opponent but have no counterpart are the backfill queue
 * ({@link planCaselistOpponentSync}) that `syncOpponentRounds` works through.
 *
 * @module lib/caselist/opponent-coverage
 */

import { asc, count, eq, sql } from "drizzle-orm"
import type { getDBFromContext, getCorpusDBFromContext } from "@/lib/database/context"
import {
  caselistTeamPages,
  caselistTeamRounds,
  type CaselistTeamPageRow,
  type CaselistTeamRoundRow,
} from "@/lib/database/schema"
import { DATASET_CASELIST_FORMAT } from "./team-caselist"
import { ensureCaselistTeamTables } from "./team-caselist-sync"
import {
  oppositeSide,
  pairRound,
  type PairedRound,
  tournamentKey,
  tournamentKeysMatch,
} from "./opponent-match"

type Database = Awaited<ReturnType<typeof getDBFromContext>>

/** Rows read per query, so a big caselist does not come back in one result. */
const READ_PAGE = 2000

/** Unpaired rounds a coverage answer lists as examples. */
export const COVERAGE_SAMPLE = 25

/** Rounds a backfill plan lists at most. */
const MAX_PLANNED_ROUNDS = 2000

/** One synced caselist, before its pairing is computed. */
export interface CoverageCaselist {
  slug: string
  label: string
  /** The rankings dataset the caselist is disclosed for; picks the ranked school spellings. */
  dataset: string | null
  pages: number
  rounds: number
}

/** A round whose other side is not stored. */
export interface UnpairedRound {
  roundId: number
  school: string
  team: string
  side: string
  tournament: string
  round: string
  opponent: string
}

export interface CaselistCoverage extends CoverageCaselist {
  /** Rounds that name an opponent. */
  withOpponent: number
  /** Rounds with no opponent text, which cannot be paired. */
  noOpponent: number
  /** Rounds whose other side is stored. */
  paired: number
  /** Rounds that name an opponent whose side is not stored. */
  unpaired: number
  /** Distinct full debates: both sides stored, each counted once. */
  fullDebates: number
  /** The newest unpaired rounds, up to {@link COVERAGE_SAMPLE}. */
  unmatched: UnpairedRound[]
}

/** The rankings dataset a caselist's format belongs to, or null. */
export function datasetForCaselist(event: string | null, level: string | null): string | null {
  const entry = Object.entries(DATASET_CASELIST_FORMAT).find(
    ([, format]) => format.level === level && (format.event === event || (format.event === "policy" && event === "cx")),
  )
  return entry?.[0] ?? null
}

/** Every caselist with synced pages, newest season first, with its page and round counts. */
export async function listCoverageCaselists(db: Database): Promise<CoverageCaselist[]> {
  await ensureCaselistTeamTables(db)
  const pages = (await db
    .select({
      slug: caselistTeamPages.caselistSlug,
      label: sql<string>`max(${caselistTeamPages.caselistLabel})`,
      event: sql<string | null>`max(${caselistTeamPages.event})`,
      level: sql<string | null>`max(${caselistTeamPages.level})`,
      year: sql<number>`max(${caselistTeamPages.year})`,
      pages: count(),
    })
    .from(caselistTeamPages)
    .groupBy(caselistTeamPages.caselistSlug)) as {
    slug: string
    label: string
    event: string | null
    level: string | null
    year: number
    pages: number
  }[]
  const rounds = (await db
    .select({ slug: caselistTeamPages.caselistSlug, rounds: count() })
    .from(caselistTeamRounds)
    .innerJoin(caselistTeamPages, eq(caselistTeamPages.id, caselistTeamRounds.pageId))
    .groupBy(caselistTeamPages.caselistSlug)) as { slug: string; rounds: number }[]
  const roundCounts = new Map(rounds.map((row) => [row.slug, Number(row.rounds)]))
  return pages
    .sort((a, b) => b.year - a.year || a.slug.localeCompare(b.slug))
    .map((row) => ({
      slug: row.slug,
      label: row.label,
      dataset: datasetForCaselist(row.event, row.level),
      pages: Number(row.pages),
      rounds: roundCounts.get(row.slug) ?? 0,
    }))
}

/**
 * Pairs every round on `pages` with its other side, in memory. Candidates are
 * narrowed by round number, opposite side and tournament before the (costly)
 * opponent-name comparison.
 */
export function pairAllRounds(
  pages: CaselistTeamPageRow[],
  rounds: CaselistTeamRoundRow[],
): Map<number, PairedRound> {
  const pageById = new Map(pages.map((page) => [page.id, page]))
  const keyed = rounds.flatMap((round) => {
    const page = pageById.get(round.pageId)
    return page ? [{ round, page, key: tournamentKey(round.tournament), no: round.round.trim().toLowerCase() }] : []
  })
  const byRound = new Map<string, typeof keyed>()
  for (const entry of keyed) {
    const list = byRound.get(entry.no) ?? []
    list.push(entry)
    byRound.set(entry.no, list)
  }

  const paired = new Map<number, PairedRound>()
  for (const own of keyed) {
    if (!own.round.opponent?.trim()) continue
    const wanted = oppositeSide(own.round.side)
    const candidates = (byRound.get(own.no) ?? []).filter(
      (entry) =>
        entry.page.id !== own.page.id &&
        (!wanted || !entry.round.side || entry.round.side.toUpperCase() === wanted) &&
        tournamentKeysMatch(own.key, entry.key),
    )
    const match = pairRound(own, candidates)
    if (match) paired.set(own.round.roundId, match)
  }
  return paired
}

/** Pages and rounds for one caselist slug, paged so a large season stays manageable. */
export async function loadCaselistPagesAndRounds(db: Database, slug: string) {
  const pages = (await db
    .select()
    .from(caselistTeamPages)
    .where(eq(caselistTeamPages.caselistSlug, slug))) as CaselistTeamPageRow[]
  const rounds: CaselistTeamRoundRow[] = []
  for (let offset = 0; ; offset += READ_PAGE) {
    const rows = (await db
      .select({
        roundId: caselistTeamRounds.roundId,
        pageId: caselistTeamRounds.pageId,
        side: caselistTeamRounds.side,
        tournament: caselistTeamRounds.tournament,
        round: caselistTeamRounds.round,
        opponent: caselistTeamRounds.opponent,
        judge: caselistTeamRounds.judge,
        opensource: caselistTeamRounds.opensource,
        video: caselistTeamRounds.video,
        createdAt: caselistTeamRounds.createdAt,
        documentId: caselistTeamRounds.documentId,
      })
      .from(caselistTeamRounds)
      .innerJoin(caselistTeamPages, eq(caselistTeamPages.id, caselistTeamRounds.pageId))
      .where(eq(caselistTeamPages.caselistSlug, slug))
      .orderBy(asc(caselistTeamRounds.roundId))
      .limit(READ_PAGE)
      .offset(offset)) as Omit<CaselistTeamRoundRow, "report">[]
    // Report text is not needed to pair rounds and is the heaviest column.
    rounds.push(...rows.map((row) => ({ ...row, report: null })))
    if (rows.length < READ_PAGE) break
  }
  return { pages, rounds }
}

const newestFirst = (a: CaselistTeamRoundRow, b: CaselistTeamRoundRow) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")

/** Pairs one caselist's synced rounds and reports what has its other side and what does not. */
export async function caselistOpponentCoverage(db: Database, slug: string): Promise<CaselistCoverage | null> {
  await ensureCaselistTeamTables(db)
  const { pages, rounds } = await loadCaselistPagesAndRounds(db, slug)
  if (pages.length === 0) return null
  const paired = pairAllRounds(pages, rounds)
  const pageById = new Map(pages.map((page) => [page.id, page]))
  const withOpponent = rounds.filter((round) => round.opponent?.trim())
  const unpaired = withOpponent.filter((round) => !paired.has(round.roundId)).sort(newestFirst)
  const debates = new Set<string>()
  for (const [roundId, pair] of paired) debates.add([roundId, pair.round.roundId].sort((a, b) => a - b).join("-"))
  const [first] = pages
  return {
    slug,
    label: first.caselistLabel,
    dataset: datasetForCaselist(first.event, first.level),
    pages: pages.length,
    rounds: rounds.length,
    withOpponent: withOpponent.length,
    noOpponent: rounds.length - withOpponent.length,
    paired: paired.size,
    unpaired: unpaired.length,
    fullDebates: debates.size,
    unmatched: unpaired.slice(0, COVERAGE_SAMPLE).map((round) => {
      const page = pageById.get(round.pageId)!
      return {
        roundId: round.roundId,
        school: page.schoolDisplayName,
        team: page.teamDisplayName,
        side: round.side,
        tournament: round.tournament,
        round: round.round,
        opponent: round.opponent ?? "",
      }
    }),
  }
}

/**
 * The backfill queue for one caselist: the rounds that name an opponent but
 * have no counterpart stored, newest first, for `syncOpponentRounds` to work
 * through in small batches.
 */
export async function planCaselistOpponentSync(db: Database, slug: string): Promise<number[]> {
  await ensureCaselistTeamTables(db)
  const { pages, rounds } = await loadCaselistPagesAndRounds(db, slug)
  const paired = pairAllRounds(pages, rounds)
  return rounds
    .filter((round) => round.opponent?.trim() && !paired.has(round.roundId))
    .sort(newestFirst)
    .slice(0, MAX_PLANNED_ROUNDS)
    .map((round) => round.roundId)
}
