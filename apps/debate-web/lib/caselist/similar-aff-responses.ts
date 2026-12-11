/**
 * @fileoverview Lookup cards and offcases similar teams ran against similar
 * affs this season — the grounding data for Response AI in the FIAT sidebar.
 *
 * Matches Aff wiki cite titles to speech keywords, finds Neg cite titles on
 * the paired opponent rounds (and other Neg cites from those pages), and
 * tops up with Neg `debate_cards` for the season year. Ranking is pure so
 * Vitest can cover it without D1.
 *
 * @module lib/caselist/similar-aff-responses
 */

import { and, desc, eq, or, sql } from "drizzle-orm"
import { CURRENT_SEASON } from "@debate-ai/research-evidence/src/caselist/caselist-config"
import {
  mergeResponseAiHits,
  rankResponseAiHits,
  type ResponseAiCaselistEvidence,
  type ResponseAiCaselistHit,
} from "@debate-ai/round/src/round/response-ai"
import type { getDBFromContext, getCorpusDBFromContext } from "@/lib/database/context"
import {
  caselistTeamCites,
  caselistTeamPages,
  caselistTeamRounds,
  debateCards,
} from "@/lib/database/schema"
import { escapeLikePattern } from "@/lib/search/debate-card-search"
import { findPairedRounds } from "./opponent-match"
import { ensureCaselistTeamTables } from "./team-caselist-sync"

type Database = Awaited<ReturnType<typeof getDBFromContext>>

/** Opening calendar year for the current openCaselist season (2026 for 26). */
export function responseAiSeasonYear(season = CURRENT_SEASON): number {
  return 2000 + season
}

const AFF_TITLE = /\b(1ac|2ac|ac|aff|advantage|plan)\b/i
const NEG_OFFCASE_TITLE =
  /\b(1nc|2nc|2nr|neg|da|disad|cp|counterplan|k\b|Kritik|topicality|\bt\b|theory|framework)\b/i

export function isAffCiteTitle(title: string): boolean {
  return AFF_TITLE.test(title)
}

export function isOffcaseCiteTitle(title: string): boolean {
  return NEG_OFFCASE_TITLE.test(title) && !isAffCiteTitle(title)
}

/** Keyword overlap score: +1 per field hit. */
export function keywordMatchScore(text: string, keywords: readonly string[]): number {
  const hay = text.toLowerCase()
  let score = 0
  for (const keyword of keywords) {
    if (!keyword) continue
    if (hay.includes(keyword.toLowerCase())) score += 1
  }
  return score
}

export type SimilarAffLookupInput = {
  keywords: readonly string[]
  /** Cap on ranked offcases / cards each. */
  topN?: number
  thisSeasonOnly?: boolean
  includeOffcases?: boolean
  includeCards?: boolean
  /** Override season year (tests). */
  seasonYear?: number
}

type CiteRow = {
  citeId: number
  title: string
  cites: string
  side: string | null
  roundId: number | null
  pageId: string
  school: string
  team: string
  year: number
  /** Aff title this Neg cite was paired against, when known. */
  similarAff?: string
}

function citeHit(
  kind: ResponseAiCaselistHit["kind"],
  title: string,
  score: number,
  row: Pick<CiteRow, "school" | "team">,
  similarAff?: string,
  detail?: string,
): ResponseAiCaselistHit {
  return {
    kind,
    title: title.trim(),
    score,
    count: 1,
    school: row.school || undefined,
    team: row.team || undefined,
    similarAff: similarAff?.trim() || undefined,
    detail,
  }
}

/**
 * Pure ranking step: given Aff cite matches and Neg cite/card candidates,
 * produce the Response AI evidence payload.
 */
export function buildSimilarAffEvidence(input: {
  seasonYear: number
  affCites: CiteRow[]
  negCites: CiteRow[]
  cardHits: ResponseAiCaselistHit[]
  keywords: readonly string[]
  topN: number
  includeOffcases: boolean
  includeCards: boolean
}): ResponseAiCaselistEvidence {
  const similarAffs = rankResponseAiHits(
    mergeResponseAiHits(
      input.affCites.map((row) => {
        const score =
          keywordMatchScore(`${row.title} ${row.cites}`, input.keywords) * 2 +
          (isAffCiteTitle(row.title) ? 2 : 0)
        return citeHit("similar-aff", row.title, score, row, row.title)
      }),
    ),
    input.topN,
  )

  const offcases = input.includeOffcases
    ? rankResponseAiHits(
        mergeResponseAiHits(
          input.negCites
            .filter(
              (row) =>
                isOffcaseCiteTitle(row.title) || (row.side ?? "").toUpperCase().startsWith("N"),
            )
            .map((row) => {
              const score =
                keywordMatchScore(`${row.title} ${row.cites}`, input.keywords) +
                (isOffcaseCiteTitle(row.title) ? 3 : 1) +
                (row.similarAff ? 2 : 0)
              const similarAff = row.similarAff || similarAffs[0]?.title
              return citeHit("offcase", row.title, score, row, similarAff)
            }),
        ),
        input.topN,
      )
    : []

  const cards = input.includeCards
    ? rankResponseAiHits(mergeResponseAiHits(input.cardHits), input.topN)
    : []

  return { seasonYear: input.seasonYear, similarAffs, offcases, cards }
}

/**
 * Queries synced caselist cites and Neg cards for Response AI grounding.
 */
export async function lookupSimilarAffResponses(
  db: Database,
  input: SimilarAffLookupInput,
): Promise<ResponseAiCaselistEvidence> {
  const keywords = input.keywords.map((k) => k.trim().toLowerCase()).filter((k) => k.length >= 3)
  const topN = Math.min(Math.max(input.topN ?? 5, 1), 15)
  const thisSeasonOnly = input.thisSeasonOnly !== false
  const includeOffcases = input.includeOffcases !== false
  const includeCards = input.includeCards !== false
  const seasonYear = input.seasonYear ?? responseAiSeasonYear()

  if (keywords.length === 0) {
    return { seasonYear, similarAffs: [], offcases: [], cards: [] }
  }

  await ensureCaselistTeamTables(db)

  const likeParts = keywords.slice(0, 6).map((keyword) => {
    const pattern = `%${escapeLikePattern(keyword)}%`
    return or(
      sql`${caselistTeamCites.title} LIKE ${pattern} ESCAPE '\\'`,
      sql`${caselistTeamCites.cites} LIKE ${pattern} ESCAPE '\\'`,
    )!
  })

  const yearFilter = thisSeasonOnly ? eq(caselistTeamPages.year, seasonYear) : undefined
  const citeWhere = yearFilter ? and(yearFilter, or(...likeParts)) : or(...likeParts)

  const matched = (await db
    .select({
      citeId: caselistTeamCites.citeId,
      title: caselistTeamCites.title,
      cites: caselistTeamCites.cites,
      side: caselistTeamCites.side,
      roundId: caselistTeamCites.roundId,
      pageId: caselistTeamCites.pageId,
      school: caselistTeamPages.schoolDisplayName,
      team: caselistTeamPages.teamDisplayName,
      year: caselistTeamPages.year,
    })
    .from(caselistTeamCites)
    .innerJoin(caselistTeamPages, eq(caselistTeamCites.pageId, caselistTeamPages.id))
    .where(citeWhere)
    .limit(120)) as CiteRow[]

  const affCites = matched.filter(
    (row) => isAffCiteTitle(row.title) || (row.side ?? "").toUpperCase().startsWith("A"),
  )

  let negCites: CiteRow[] = matched.filter(
    (row) => isOffcaseCiteTitle(row.title) || (row.side ?? "").toUpperCase().startsWith("N"),
  )

  // Prefer Neg cites from rounds paired against the matched Aff rounds.
  if (includeOffcases && affCites.length > 0) {
    const affRoundIds = [
      ...new Set(affCites.map((row) => row.roundId).filter((id): id is number => id != null)),
    ].slice(0, 30)

    if (affRoundIds.length > 0) {
      const affRounds = (await db
        .select()
        .from(caselistTeamRounds)
        .where(or(...affRoundIds.map((id) => eq(caselistTeamRounds.roundId, id))))) as (typeof caselistTeamRounds.$inferSelect)[]
      const pageIds = [...new Set(affRounds.map((round) => round.pageId))]
      const pages =
        pageIds.length === 0
          ? []
          : ((await db
              .select()
              .from(caselistTeamPages)
              .where(or(...pageIds.map((id) => eq(caselistTeamPages.id, id))))) as (typeof caselistTeamPages.$inferSelect)[])

      const paired = await findPairedRounds(db, pages, affRounds)
      const affTitleByNegRound = new Map<number, string>()
      for (const [affRoundId, pair] of paired) {
        const affTitle = affCites.find((row) => row.roundId === affRoundId)?.title
        if (affTitle) affTitleByNegRound.set(pair.round.roundId, affTitle)
      }

      const pairedNegRoundIds = [...affTitleByNegRound.keys()]
      if (pairedNegRoundIds.length > 0) {
        const pairedCites = (await db
          .select({
            citeId: caselistTeamCites.citeId,
            title: caselistTeamCites.title,
            cites: caselistTeamCites.cites,
            side: caselistTeamCites.side,
            roundId: caselistTeamCites.roundId,
            pageId: caselistTeamCites.pageId,
            school: caselistTeamPages.schoolDisplayName,
            team: caselistTeamPages.teamDisplayName,
            year: caselistTeamPages.year,
          })
          .from(caselistTeamCites)
          .innerJoin(caselistTeamPages, eq(caselistTeamCites.pageId, caselistTeamPages.id))
          .where(
            and(
              or(...pairedNegRoundIds.map((id) => eq(caselistTeamCites.roundId, id))),
              thisSeasonOnly ? eq(caselistTeamPages.year, seasonYear) : undefined,
            ),
          )
          .limit(80)) as CiteRow[]

        negCites = [
          ...pairedCites.map((cite) => ({
            ...cite,
            similarAff: cite.roundId != null ? affTitleByNegRound.get(cite.roundId) : undefined,
          })),
          ...negCites,
        ]
      }
    }
  }

  const cardHits: ResponseAiCaselistHit[] = []
  if (includeCards) {
    const cardLikes = keywords.slice(0, 5).map((keyword) => {
      const pattern = `%${escapeLikePattern(keyword)}%`
      return or(
        sql`${debateCards.tag} LIKE ${pattern} ESCAPE '\\'`,
        sql`${debateCards.pocket} LIKE ${pattern} ESCAPE '\\'`,
        sql`${debateCards.hat} LIKE ${pattern} ESCAPE '\\'`,
        sql`${debateCards.block} LIKE ${pattern} ESCAPE '\\'`,
        sql`${debateCards.spoken} LIKE ${pattern} ESCAPE '\\'`,
      )!
    })
    const cardWhere = and(
      thisSeasonOnly ? eq(debateCards.year, seasonYear) : undefined,
      or(eq(debateCards.side, "N"), eq(debateCards.side, "Neg"), eq(debateCards.side, "n")),
      or(...cardLikes),
    )
    const cards = await db
      .select({
        id: debateCards.id,
        tag: debateCards.tag,
        pocket: debateCards.pocket,
        hat: debateCards.hat,
        block: debateCards.block,
        duplicateCount: debateCards.duplicateCount,
        caselistDisplayName: debateCards.caselistDisplayName,
        spoken: debateCards.spoken,
      })
      .from(debateCards)
      .where(cardWhere)
      .orderBy(desc(debateCards.duplicateCount), desc(debateCards.id))
      .limit(40)

    for (const card of cards) {
      const title =
        [card.pocket, card.hat, card.block].filter(Boolean).join(" > ") ||
        card.tag ||
        `Card ${card.id}`
      const score =
        keywordMatchScore(
          `${card.tag} ${card.pocket} ${card.hat} ${card.block} ${card.spoken}`,
          keywords,
        ) *
          2 +
        Math.min(card.duplicateCount, 20)
      cardHits.push({
        kind: "card",
        title,
        score,
        count: Math.max(1, card.duplicateCount || 1),
        school: card.caselistDisplayName || undefined,
        detail: card.tag || undefined,
      })
    }
  }

  return buildSimilarAffEvidence({
    seasonYear,
    affCites,
    negCites,
    cardHits,
    keywords,
    topN,
    includeOffcases,
    includeCards,
  })
}
