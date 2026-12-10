/**
 * GET /api/rankings/head-to-head?format=&season= — one past season of the
 * "Who debated whom" graph from D1. Without season, returns the index.
 */

import { NextResponse, type NextRequest } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import {
  listHeadToHeadSeasonKeys,
  readHeadToHeadIndex,
  readHeadToHeadSeason,
} from "@/lib/rankings/rankings-catalog-store";

const NO_STORE = { "Cache-Control": "no-store" };
const CACHED = { "Cache-Control": "public, max-age=3600, s-maxage=86400" };

export async function GET(request: NextRequest) {
  try {
    const db = await getDBFromContext();
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format");
    const seasonRaw = searchParams.get("season");

    if (!format || !seasonRaw) {
      const index = await readHeadToHeadIndex(db);
      const keys = await listHeadToHeadSeasonKeys(db);
      return NextResponse.json(
        { source: "database", index: index ?? {}, keys },
        { headers: index ? CACHED : NO_STORE },
      );
    }

    const season = Number(seasonRaw);
    if (!Number.isFinite(season)) {
      return NextResponse.json({ error: "invalid season" }, { status: 400, headers: NO_STORE });
    }

    const file = await readHeadToHeadSeason(db, format, season);
    if (!file) {
      return NextResponse.json(
        { source: "database", file: null },
        { status: 200, headers: NO_STORE },
      );
    }
    return NextResponse.json({ source: "database", file }, { headers: CACHED });
  } catch (error) {
    console.error("[head-to-head]", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { source: "database", error: "database unavailable" },
      { status: 503, headers: NO_STORE },
    );
  }
}
