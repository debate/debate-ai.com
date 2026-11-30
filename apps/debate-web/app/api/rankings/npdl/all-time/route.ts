import { NextResponse } from "next/server";
import { buildNpdlAllTime, type NpdlAllTimeResponse } from "@debate-ai/rankings/src/sync/npdl-all-time";
import { currentSeasonYear } from "@debate-ai/rankings/src/leaderboard/leaderboardUtils";
import { loadNpdlSeasons } from "@/lib/rankings/npdl-finished-seasons";

/**
 * `GET /api/rankings/npdl/all-time`: the greatest Parli (NPDL) teams and
 * schools of all time, over every finished season since 2017-18
 * (`buildNpdlAllTime`: the high school program-strength formula applied to the
 * league's published team ranks). Seasons come from D1 with the bundled
 * snapshot as the fallback (`loadNpdlSeasons`).
 */
export async function GET() {
  const { seasons, fromDatabase } = await loadNpdlSeasons("npdl-all-time");

  const built = buildNpdlAllTime(seasons, { lastYear: currentSeasonYear() - 1 });
  const body: NpdlAllTimeResponse = { ...built, source: fromDatabase ? "database" : "snapshot" };
  if (!body.teams.length && !body.schools.length) {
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
