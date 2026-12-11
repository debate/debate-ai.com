/**
 * GET /api/response-ai/caselist — ranked cards and offcases similar teams ran
 * against similar affs this season. Grounds the FIAT Response AI modal.
 *
 * Query: `q` (keywords), `topN`, `thisSeasonOnly`, `includeOffcases`,
 * `includeCards`. Public read of already-synced caselist / card rows.
 */
import { NextResponse } from "next/server"
import { extractResponseAiKeywords } from "@debate-ai/round/src/round/response-ai"
import { getCorpusDBFromContext } from "@/lib/database/context"
import { lookupSimilarAffResponses } from "@/lib/caselist/similar-aff-responses"
import { describeError } from "@/lib/database/errors"

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const q = (searchParams.get("q") ?? "").trim()
  if (!q) {
    return NextResponse.json({ error: "Missing q (keywords)" }, { status: 400 })
  }

  const topN = Number.parseInt(searchParams.get("topN") ?? "5", 10)
  const thisSeasonOnly = searchParams.get("thisSeasonOnly") !== "0"
  const includeOffcases = searchParams.get("includeOffcases") !== "0"
  const includeCards = searchParams.get("includeCards") !== "0"
  const keywords = extractResponseAiKeywords(q, 10)

  try {
    const db = await getCorpusDBFromContext()
    const evidence = await lookupSimilarAffResponses(db, {
      keywords: keywords.length > 0 ? keywords : q.split(/\s+/).filter(Boolean),
      topN: Number.isFinite(topN) ? topN : 5,
      thisSeasonOnly,
      includeOffcases,
      includeCards,
    })
    return NextResponse.json(evidence, {
      headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" },
    })
  } catch (error) {
    return NextResponse.json(
      { error: describeError(error) || "Caselist lookup failed." },
      { status: 500 },
    )
  }
}
