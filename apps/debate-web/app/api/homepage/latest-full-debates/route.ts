import { NextResponse, type NextRequest } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import {
  HOMEPAGE_FULL_DEBATES_LIMIT,
  listLatestStoredFullDebates,
} from "@/lib/caselist/full-debates"
import { buildNewsfeedDebate, NEWSFEED_FORMATS } from "@/lib/news/newsfeed"

/**
 * @fileoverview Homepage "Latest full debates" marquee: Aff+Neg rounds where
 * both speech docs are stored, newest first.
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
    const db = await getDBFromContext()
    const debates = await listLatestStoredFullDebates(db, { limit })
    const items = debates
      .map((debate) => {
        const item = buildNewsfeedDebate(debate)
        if (!item) return null
        return {
          id: item.id,
          title: item.title,
          body: item.body,
          href: item.href,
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
