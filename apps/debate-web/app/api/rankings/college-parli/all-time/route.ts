import { NextResponse } from "next/server";
import {
  buildCollegeParliAllTime,
  type CollegeParliAllTimeResponse,
  type CollegeParliSeasonRankings,
} from "@debate-ai/rankings/src/sync/college-parli-rankings";
import { currentSeasonYear } from "@debate-ai/rankings/src/leaderboard/leaderboardUtils";
import { getDBFromContext } from "@/lib/database/context";
import { ensureCollegeParliSeeded } from "@/lib/rankings/college-parli-seed";
import { readCollegeParliIndex, readCollegeParliSeason } from "@/lib/rankings/rankings-catalog-store";

/**
 * `GET /api/rankings/college-parli/all-time`: greatest College Parli teams and
 * schools by counted wins over every finished season in the snapshot.
 */
export async function GET() {
  try {
    const db = await getDBFromContext();
    await ensureCollegeParliSeeded(db);
    const index = await readCollegeParliIndex(db);
    const availableSeasons = index?.seasons ?? [];
    const bySeason: Record<string, CollegeParliSeasonRankings> = {};
    for (const season of availableSeasons) {
      const table = await readCollegeParliSeason(db, season);
      if (table) bySeason[season] = table;
    }
    const built = buildCollegeParliAllTime(
      { seasons: availableSeasons, bySeason },
      { lastYear: currentSeasonYear() - 1 },
    );
    const body: CollegeParliAllTimeResponse = { ...built, availableSeasons, source: "database" };
    if (!body.teams.length && !body.schools.length) {
      return NextResponse.json(body, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json(body, {
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400" },
    });
  } catch (error) {
    console.error("[college-parli-all-time]", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { source: "database", seasons: [], availableSeasons: [], teams: [], schools: [], error: "database unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
