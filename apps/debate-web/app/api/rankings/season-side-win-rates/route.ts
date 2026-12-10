/**
 * GET /api/rankings/season-side-win-rates?format=&season= — past-season
 * Aff/Neg/Elim rates for the top 100 from D1.
 */

import { NextResponse, type NextRequest } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { readSeasonSideWinRates } from "@/lib/rankings/rankings-catalog-store";

const NO_STORE = { "Cache-Control": "no-store" };
const CACHED = { "Cache-Control": "public, max-age=3600, s-maxage=86400" };

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format");
    const seasonRaw = searchParams.get("season");
    if (!format || !seasonRaw) {
      return NextResponse.json({ error: "format and season required" }, { status: 400, headers: NO_STORE });
    }
    const season = Number(seasonRaw);
    if (!Number.isFinite(season)) {
      return NextResponse.json({ error: "invalid season" }, { status: 400, headers: NO_STORE });
    }

    const db = await getDBFromContext();
    const file = await readSeasonSideWinRates(db, format, season);
    if (!file) {
      return NextResponse.json({ source: "database", file: null }, { status: 200, headers: NO_STORE });
    }
    return NextResponse.json({ source: "database", file }, { headers: CACHED });
  } catch (error) {
    console.error("[season-side-win-rates]", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { source: "database", file: null, error: "database unavailable" },
      { status: 503, headers: NO_STORE },
    );
  }
}
