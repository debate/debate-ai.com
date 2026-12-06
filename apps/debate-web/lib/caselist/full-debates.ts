/**
 * @fileoverview Lists reconstructed "full debates" for the admin panel: paired
 * rounds where both sides are stored in `caselist_team_*`, including whether
 * each side's open-source document is downloaded and how many cards it holds.
 *
 * Pairing reuses {@link pairAllRounds}; there is no separate debates table.
 *
 * @module lib/caselist/full-debates
 */

import { inArray } from "drizzle-orm"
import type { getDBFromContext } from "@/lib/database/context"
import { caselistDocuments } from "@/lib/database/schema"
import {
  datasetForCaselist,
  loadCaselistPagesAndRounds,
  pairAllRounds,
} from "./opponent-coverage"
import { ensureCaselistTeamTables } from "./team-caselist-sync"

type Database = Awaited<ReturnType<typeof getDBFromContext>>

/** Debates returned in one list call (keeps the admin payload small). */
export const FULL_DEBATES_LIMIT = 100

/** One side of a reconstructed debate. */
export interface FullDebateSide {
  roundId: number
  school: string
  team: string
  side: string
  opensource: string | null
  documentId: number | null
  cardCount: number
  /** True when the opensource `.docx` has been stored (HTML may still be empty if conversion failed). */
  stored: boolean
}

/** One paired round, counted once (lower `roundId` is `aff` when sides are known). */
export interface FullDebate {
  id: string
  caselistSlug: string
  caselistLabel: string
  dataset: string | null
  year: number
  tournament: string
  round: string
  /** openCaselist round `created_at` (ISO-ish text), when either side has one. */
  createdAt: string | null
  aff: FullDebateSide
  neg: FullDebateSide
  /** Document ids that can be card-imported (stored with a positive cardCount or any stored HTML doc). */
  importableDocumentIds: number[]
  pendingFiles: string[]
}

function sideOf(
  page: { schoolDisplayName: string; teamDisplayName: string },
  round: {
    roundId: number
    side: string
    opensource: string | null
    documentId: number | null
  },
  cardCount: number,
): FullDebateSide {
  return {
    roundId: round.roundId,
    school: page.schoolDisplayName,
    team: page.teamDisplayName,
    side: round.side,
    opensource: round.opensource,
    documentId: round.documentId,
    cardCount,
    stored: round.documentId !== null,
  }
}

/**
 * Reconstructed full debates for one caselist, newest first.
 *
 * Each debate is a unique pair of opposite-side rounds. Prior seasons appear
 * when their caselist slug is listed (coverage caselists are newest-year first).
 */
export async function listFullDebates(
  db: Database,
  slug: string,
  options: { limit?: number } = {},
): Promise<{ caselist: { slug: string; label: string; dataset: string | null; year: number }; debates: FullDebate[] } | null> {
  await ensureCaselistTeamTables(db)
  const { pages, rounds } = await loadCaselistPagesAndRounds(db, slug)
  if (pages.length === 0) return null

  const pageById = new Map(pages.map((page) => [page.id, page]))
  const paired = pairAllRounds(pages, rounds)
  const seen = new Set<string>()
  const limit = options.limit ?? FULL_DEBATES_LIMIT
  const candidates: { a: (typeof rounds)[number]; b: (typeof rounds)[number]; pageA: (typeof pages)[number]; pageB: (typeof pages)[number] }[] = []

  for (const round of rounds) {
    const pair = paired.get(round.roundId)
    if (!pair) continue
    const key = [round.roundId, pair.round.roundId].sort((a, b) => a - b).join("-")
    if (seen.has(key)) continue
    seen.add(key)
    const pageA = pageById.get(round.pageId)
    const pageB = pageById.get(pair.round.pageId)
    if (!pageA || !pageB) continue
    candidates.push({ a: round, b: pair.round, pageA, pageB })
  }

  candidates.sort((left, right) => {
    const aAt = left.a.createdAt ?? ""
    const bAt = right.a.createdAt ?? ""
    return bAt.localeCompare(aAt) || left.a.roundId - right.a.roundId
  })

  const slice = candidates.slice(0, limit)
  const documentIds = [
    ...new Set(
      slice.flatMap((entry) => [entry.a.documentId, entry.b.documentId].filter((id): id is number => id !== null)),
    ),
  ]
  const cardCounts = new Map<number, number>()
  if (documentIds.length > 0) {
    const rows = (await db
      .select({ id: caselistDocuments.id, cardCount: caselistDocuments.cardCount })
      .from(caselistDocuments)
      .where(inArray(caselistDocuments.id, documentIds))) as { id: number; cardCount: number }[]
    for (const row of rows) cardCounts.set(row.id, Number(row.cardCount) || 0)
  }

  const [first] = pages
  const debates: FullDebate[] = slice.map(({ a, b, pageA, pageB }) => {
    const aIsAff = a.side.toUpperCase() === "A" || (!a.side && b.side.toUpperCase() === "N")
    const affRound = aIsAff ? a : b
    const negRound = aIsAff ? b : a
    const affPage = aIsAff ? pageA : pageB
    const negPage = aIsAff ? pageB : pageA
    const aff = sideOf(affPage, affRound, affRound.documentId !== null ? (cardCounts.get(affRound.documentId) ?? 0) : 0)
    const neg = sideOf(negPage, negRound, negRound.documentId !== null ? (cardCounts.get(negRound.documentId) ?? 0) : 0)
    const importableDocumentIds = [aff, neg]
      .filter((side) => side.documentId !== null && side.cardCount > 0)
      .map((side) => side.documentId!)
    const pendingFiles = [aff, neg]
      .filter((side) => side.opensource && !side.stored)
      .map((side) => side.opensource!)
    return {
      id: [aff.roundId, neg.roundId].sort((x, y) => x - y).join("-"),
      caselistSlug: slug,
      caselistLabel: first.caselistLabel,
      dataset: datasetForCaselist(first.event, first.level),
      year: first.year,
      tournament: affRound.tournament || negRound.tournament,
      round: affRound.round || negRound.round,
      createdAt: affRound.createdAt || negRound.createdAt || null,
      aff,
      neg,
      importableDocumentIds,
      pendingFiles,
    }
  })

  return {
    caselist: {
      slug,
      label: first.caselistLabel,
      dataset: datasetForCaselist(first.event, first.level),
      year: first.year,
    },
    debates,
  }
}
