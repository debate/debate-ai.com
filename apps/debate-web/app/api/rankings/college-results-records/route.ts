/**
 * GET /api/rankings/college-results-records?season= — College Debate Results
 * top-500 team records (who they debated + Aff/Neg/Elim stats) from D1.
 */

import { NextResponse, type NextRequest } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { readCollegeResultsRecords } from "@/lib/rankings/rankings-catalog-store";

const NO_STORE = { "Cache-Control": "no-store" };
const CACHED = { "Cache-Control": "public, max-age=3600, s-maxage=86400" };

export async function GET(request: NextRequest) {
  try {
    const seasonRaw = new URL(request.url).searchParams.get("season");
    if (!seasonRaw) {
      return NextResponse.json({ error: "season required" }, { status: 400, headers: NO_STORE });
    }
    const season = Number(seasonRaw);
    if (!Number.isFinite(season)) {
      return NextResponse.json({ error: "invalid season" }, { status: 400, headers: NO_STORE });
    }

    const db = await getDBFromContext();
    const file = await readCollegeResultsRecords(db, season);
    if (!file) {
      return NextResponse.json({ source: "database", file: null }, { status: 200, headers: NO_STORE });
    }
    return NextResponse.json({ source: "database", file }, { headers: CACHED });
  } catch (error) {
    console.error("[college-results-records]", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { source: "database", file: null, error: "database unavailable" },
      { status: 503, headers: NO_STORE },
    );
  }
}
