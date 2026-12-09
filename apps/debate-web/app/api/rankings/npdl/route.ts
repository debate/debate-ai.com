import { NextResponse, type NextRequest } from "next/server";
import { NPDL_SEASONS, type NpdlSeasonRankings } from "@debate-ai/rankings/src/sync/sync-npdl-rankings";
import { getDBFromContext } from "@/lib/database/context";
import { getNpdlRankings } from "@/lib/rankings/npdl-rankings-store";

const hasRows = (r: NpdlSeasonRankings | null | undefined): r is NpdlSeasonRankings =>
  Boolean(r && (r.teams.length > 0 || r.schools.length > 0));

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * NPDL (high school parliamentary) national rankings for one season, read
 * from D1 (`lib/rankings/npdl-rankings-store.ts`).
 *
 * `?season=2024-25` picks a season; without it the newest season with rows is
 * returned. The daily cron keeps the newest seasons current; this route only
 * scrapes parliamentarydebate.org when a season was never saved, then saves
 * it. There is no JSON snapshot fallback — seed past seasons with
 * `bun run db:seed:rankings` (or wait for the cron backfill).
 */
export async function GET(request: NextRequest) {
  const asked = request.nextUrl.searchParams.get("season");
  if (asked && !NPDL_SEASONS.includes(asked)) {
    return NextResponse.json({ error: "unknown season" }, { status: 400, headers: NO_STORE });
  }

  try {
    const { rankings, source } = await getNpdlRankings(await getDBFromContext(), asked);
    if (hasRows(rankings)) {
      return NextResponse.json(
        { source, seasons: NPDL_SEASONS, rankings },
        { headers: { "Cache-Control": "public, max-age=1800, s-maxage=3600" } },
      );
    }
    return NextResponse.json(
      { source, seasons: NPDL_SEASONS, rankings: null },
      { headers: NO_STORE },
    );
  } catch (error) {
    console.error("[npdl-rankings] D1 read failed:", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { source: "database", seasons: NPDL_SEASONS, rankings: null, error: "database unavailable" },
      { status: 503, headers: NO_STORE },
    );
  }
}
