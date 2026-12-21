import { NextResponse, type NextRequest } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { ensureCollegeParliSeeded } from "@/lib/rankings/college-parli-seed";
import { readCollegeParliIndex, readCollegeParliSeason } from "@/lib/rankings/rankings-catalog-store";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * College Parli season rankings derived from the NPTE head-to-head snapshot.
 * `?season=2024-2025` picks a season; without it the newest season is returned.
 */
export async function GET(request: NextRequest) {
  try {
    const db = await getDBFromContext();
    await ensureCollegeParliSeeded(db);
    const index = await readCollegeParliIndex(db);
    const seasons = index?.seasons ?? [];
    const asked = request.nextUrl.searchParams.get("season");
    if (asked && !seasons.includes(asked)) {
      return NextResponse.json({ error: "unknown season" }, { status: 400, headers: NO_STORE });
    }
    const season = asked ?? seasons[0] ?? null;
    const rankings = season ? await readCollegeParliSeason(db, season) : null;
    return NextResponse.json(
      { source: "database", seasons, rankings },
      {
        headers: rankings
          ? { "Cache-Control": "public, max-age=1800, s-maxage=3600" }
          : NO_STORE,
      },
    );
  } catch (error) {
    console.error("[college-parli] D1 read failed:", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { source: "database", seasons: [], rankings: null, error: "database unavailable" },
      { status: 503, headers: NO_STORE },
    );
  }
}
