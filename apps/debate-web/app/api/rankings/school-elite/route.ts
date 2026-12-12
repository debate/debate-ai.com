import { NextResponse, type NextRequest } from "next/server";
import { SCHOOL_SEASON_FORMATS, type SchoolSeasonEvent } from "@debate-ai/rankings";
import { getDBFromContext } from "@/lib/database/context";
import { getSchoolElite } from "@/lib/rankings/school-season-store";

/**
 * `GET /api/rankings/school-elite?event=Policy|Lincoln-Douglas|Public Forum`:
 * the high school "Top 20" chart for one event on the Schools rankings tab,
 * the twenty programs with the most points in that event over the last twenty
 * years (ordered by them, so #1 leads that window) and where each ranked
 * season by season over those same twenty years (`buildHsEliteSchools`), plus
 * every program of all time that scored (`allTime`, `buildHsAllTimeSchools`)
 * for the rankings page's All time Schools view, every program over the
 * school-page last-decade window (`decade` / `decadeFrom`, `buildHsDecadeSchools`),
 * and every program over the last three seasons (`last3` / `last3From`).
 *
 * Built from the stored season rows (`lib/rankings/school-season-store.ts`);
 * while seasons are still unbuilt the response says how many (`pending`) and
 * is not cached.
 */

const DONE_CACHE = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400";

export async function GET(req: NextRequest) {
  const event = req.nextUrl.searchParams.get("event") ?? "";
  if (!SCHOOL_SEASON_FORMATS.some((f) => f.event === event)) {
    return NextResponse.json({ error: "Unknown event" }, { status: 400 });
  }
  const db = await getDBFromContext().catch(() => null);
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  try {
    const body = await getSchoolElite(db, event as SchoolSeasonEvent);
    return NextResponse.json(body, { headers: { "Cache-Control": body.pending ? "no-store" : DONE_CACHE } });
  } catch (error) {
    console.error("[school-elite] failed:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "School Top 20 unavailable" }, { status: 502 });
  }
}
