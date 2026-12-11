/**
 * @fileoverview Lists reconstructed "full debates": paired Aff/Neg rounds where
 * both sides have speech docs (opensource disclosed and/or stored). Used by the
 * admin panel, Newsfeed, and homepage marquee. Pairing reuses
 * {@link pairAllRounds}; there is no separate debates table.
 *
 * @module lib/caselist/full-debates
 */

import { inArray } from "drizzle-orm"
import type { getDBFromContext, getCorpusDBFromContext } from "@/lib/database/context"
import { caselistDocuments } from "@/lib/database/schema"
import {
  datasetForCaselist,
  listCoverageCaselists,
  loadCaselistPagesAndRounds,
  pairAllRounds,
} from "./opponent-coverage"
import { ensureCaselistTeamTables } from "./team-caselist-sync"

type Database = Awaited<ReturnType<typeof getDBFromContext>>

/** Debates returned in one list call (keeps the admin payload small). */
export const FULL_DEBATES_LIMIT = 100

/** Cap when scanning every synced caselist for open full debates. */
export const OPEN_FULL_DEBATES_SCAN_LIMIT = 200

/** Cap for the homepage "Latest full debates" marquee. */
export const HOMEPAGE_FULL_DEBATES_LIMIT = 12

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

/**
 * A side "has a speech doc" when openCaselist disclosed an opensource path or
 * we already stored the document.
 */
export function sideHasSpeechDoc(side: Pick<FullDebateSide, "opensource" | "stored">): boolean {
  return side.stored || Boolean(side.opensource?.trim())
}

/**
 * Product definition of a full debate: paired Aff and Neg rounds where both
 * sides have speech docs.
 */
export function isOpenFullDebate(debate: Pick<FullDebate, "aff" | "neg">): boolean {
  return sideHasSpeechDoc(debate.aff) && sideHasSpeechDoc(debate.neg)
}

/** Ready for public surfaces: both Aff and Neg speech docs are stored locally. */
export function isStoredFullDebate(debate: Pick<FullDebate, "aff" | "neg">): boolean {
  return debate.aff.stored && debate.neg.stored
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
 * Each debate is a unique pair of opposite-side rounds. By default only
 * {@link isOpenFullDebate} rows are returned (both Aff and Neg have speech
 * docs). Pass `requireSpeechDocs: false` to include paired rounds that still
 * lack opensource on one or both sides. Prior seasons appear when their
 * caselist slug is listed (coverage caselists are newest-year first).
 */
export async function listFullDebates(
  db: Database,
  slug: string,
  options: { limit?: number; requireSpeechDocs?: boolean } = {},
): Promise<{ caselist: { slug: string; label: string; dataset: string | null; year: number }; debates: FullDebate[] } | null> {
  await ensureCaselistTeamTables(db)
  const { pages, rounds } = await loadCaselistPagesAndRounds(db, slug)
  if (pages.length === 0) return null

  const pageById = new Map(pages.map((page) => [page.id, page]))
  const paired = pairAllRounds(pages, rounds)
  const seen = new Set<string>()
  const requireSpeechDocs = options.requireSpeechDocs !== false
  // Over-fetch when filtering so the limit applies after speech-doc checks.
  const limit = options.limit ?? FULL_DEBATES_LIMIT
  const fetchCap = requireSpeechDocs ? Math.min(limit * 4, FULL_DEBATES_LIMIT * 2) : limit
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

  const slice = candidates.slice(0, fetchCap)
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
  const debates: FullDebate[] = []
  for (const { a, b, pageA, pageB } of slice) {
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
    const debate: FullDebate = {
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
    if (requireSpeechDocs && !isOpenFullDebate(debate)) continue
    debates.push(debate)
    if (debates.length >= limit) break
  }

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

/**
 * Open full debates across every synced caselist, newest first.
 *
 * Used by the admin "Find all open full debates" action: both Aff and Neg have
 * speech docs (opensource and/or stored). Does not download files.
 */
export async function listAllOpenFullDebates(
  db: Database,
  options: { limit?: number } = {},
): Promise<{ debates: FullDebate[]; scannedCaselists: number }> {
  const limit = options.limit ?? OPEN_FULL_DEBATES_SCAN_LIMIT
  const caselists = await listCoverageCaselists(db)
  const debates: FullDebate[] = []
  for (const entry of caselists) {
    const listed = await listFullDebates(db, entry.slug, {
      limit: Math.min(FULL_DEBATES_LIMIT, limit),
      requireSpeechDocs: true,
    })
    if (!listed) continue
    debates.push(...listed.debates)
  }
  debates.sort(
    (left, right) =>
      (right.createdAt ?? "").localeCompare(left.createdAt ?? "") || left.id.localeCompare(right.id),
  )
  return { debates: debates.slice(0, limit), scannedCaselists: caselists.length }
}

/**
 * Newest full debates with both Aff and Neg speech docs stored — homepage
 * marquee source of truth (same rule as the public Newsfeed).
 */
export async function listLatestStoredFullDebates(
  db: Database,
  options: { limit?: number } = {},
): Promise<FullDebate[]> {
  const limit = options.limit ?? HOMEPAGE_FULL_DEBATES_LIMIT
  const { debates } = await listAllOpenFullDebates(db, {
    limit: Math.max(limit * 3, OPEN_FULL_DEBATES_SCAN_LIMIT),
  })
  return debates.filter(isStoredFullDebate).slice(0, limit)
}
