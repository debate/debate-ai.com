import { NextResponse } from "next/server";
import { buildNpdlEliteSchools, type NpdlEliteResponse } from "@debate-ai/rankings/src/sync/npdl-elite";
import { currentSeasonYear } from "@debate-ai/rankings/src/leaderboard/leaderboardUtils";
import { loadNpdlSeasons } from "@/lib/rankings/npdl-finished-seasons";

/**
 * `GET /api/rankings/npdl/top-20`: the Parli "Top 20" chart for the Schools
 * tab, the twenty high schools with the most program points over the last ten
 * finished NPDL seasons (2017-18 is the first the league published, so as of
 * 2026 that is nine) and where each ranked season by season
 * (`buildNpdlEliteSchools`). Seasons come from D1 with the bundled snapshot as
 * the fallback (`loadNpdlSeasons`).
 */
export async function GET() {
  const { seasons, fromDatabase } = await loadNpdlSeasons("npdl-top-20");

  const built = buildNpdlEliteSchools(seasons, { lastYear: currentSeasonYear() - 1 });
  const body: NpdlEliteResponse = { ...built, source: fromDatabase ? "database" : "snapshot" };
  if (!body.schools.length) {
    return NextResponse.json(body, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(body, {
    headers: {
      "Cache-Control": fromDatabase
        ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400"
        : "public, max-age=300, s-maxage=300",
    },
  });
}
