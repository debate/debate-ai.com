/**
 * GET /api/rankings/parli-rounds?season=2025-26 — Parli Tabroom rounds from D1.
 */

import { NextResponse, type NextRequest } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { readParliRoundsSeason } from "@/lib/rankings/rankings-catalog-store";

const NO_STORE = { "Cache-Control": "no-store" };
const CACHED = { "Cache-Control": "public, max-age=3600, s-maxage=86400" };

export async function GET(request: NextRequest) {
  try {
    const season = new URL(request.url).searchParams.get("season");
    if (!season) {
      return NextResponse.json({ error: "season required" }, { status: 400, headers: NO_STORE });
    }
    const db = await getDBFromContext();
    const rounds = await readParliRoundsSeason(db, season);
    if (!rounds) {
      return NextResponse.json({ source: "database", season: null }, { status: 200, headers: NO_STORE });
    }
    return NextResponse.json({ source: "database", season: rounds }, { headers: CACHED });
  } catch (error) {
    console.error("[parli-rounds]", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { source: "database", season: null, error: "database unavailable" },
      { status: 503, headers: NO_STORE },
    );
  }
}
