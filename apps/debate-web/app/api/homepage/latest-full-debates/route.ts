import { NextResponse, type NextRequest } from "next/server"
import { getCorpusDBFromContext } from "@/lib/database/context"
import {
  HOMEPAGE_FULL_DEBATES_LIMIT,
  listLatestStoredFullDebates,
} from "@/lib/caselist/full-debates"
import { buildNewsfeedDebate, NEWSFEED_FORMATS } from "@/lib/news/newsfeed"
import { buildFullDebateFiatHref } from "@debate-ai/round/src/round/caselist-full-debate-round"

/**
 * @fileoverview Homepage "Latest full debates" marquee: Aff+Neg rounds where
 * both speech docs are stored, newest first. Each tile links into Debate FIAT
 * with both document ids so the round opens both docs into speech slots.
 *
 * @module app/api/homepage/latest-full-debates/route
 */
export const dynamic = "force-dynamic"

const FORMAT_LABEL = Object.fromEntries(NEWSFEED_FORMATS.map((format) => [format.id, format.label])) as Record<
  string,
  string
>

export async function GET(request: NextRequest) {
  const limitParam = Number.parseInt(new URL(request.url).searchParams.get("limit") ?? "", 10)
  const limit =
    Number.isFinite(limitParam) && limitParam > 0
      ? Math.min(limitParam, 50)
      : HOMEPAGE_FULL_DEBATES_LIMIT
  try {
    const db = await getCorpusDBFromContext()
    const debates = await listLatestStoredFullDebates(db, { limit })
    const items = debates
      .map((debate) => {
        const item = buildNewsfeedDebate(debate)
        if (!item) return null
        const affDoc = item.aff.documentId
        const negDoc = item.neg.documentId
        const fiatHref =
          affDoc != null && negDoc != null
            ? buildFullDebateFiatHref({
                affDoc,
                negDoc,
                format: item.format,
                title: item.title,
                tournament: item.tournament,
                round: item.round,
                affSchool: item.aff.school,
                affTeam: item.aff.team,
                negSchool: item.neg.school,
                negTeam: item.neg.team,
                debateKey: item.id,
              })
            : null
        return {
          id: item.id,
          title: item.title,
          body: item.body,
          // Prefer FIAT deep link with both docs; fall back to Aff school profile.
          href: fiatHref ?? item.href,
          format: item.format,
          formatLabel: FORMAT_LABEL[item.format] ?? item.format,
          tournament: item.tournament,
          round: item.round,
          timestamp: item.timestamp,
          caselistLabel: item.caselistLabel,
          aff: item.aff,
          neg: item.neg,
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
    return NextResponse.json(items, {
      headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=600" },
    })
  } catch (error) {
    console.error("homepage: latest full debates failed", error)
    return NextResponse.json([])
  }
}
