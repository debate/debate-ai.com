/**
 * GET /api/rankings/parli-profile?team=<handle> or ?school=<handle>
 *
 * Looks up an HS Parli or College Parli team or school across every saved
 * season, so ranking rows can open `@handle` pages the way the Elo tables do.
 * HS seasons come from D1 (`npdl_rankings`); College Parli seasons come from
 * the catalog snapshot. Missing seasons are skipped — nothing is invented.
 */

import { NextResponse, type NextRequest } from "next/server";
import {
  findParliSchool,
  findParliTeam,
  type ParliProfileResponse,
} from "@debate-ai/rankings/src/parli-profile";
import type { CollegeParliSeasonRankings } from "@debate-ai/rankings/src/sync/college-parli-rankings";
import { NPDL_SEASONS, type NpdlSeasonRankings } from "@debate-ai/rankings/src/sync/sync-npdl-rankings";
import { getDBFromContext } from "@/lib/database/context";
import { loadNpdlSeasons } from "@/lib/rankings/npdl-finished-seasons";
import { ensureCollegeParliSeeded } from "@/lib/rankings/college-parli-seed";
import { readCollegeParliIndex, readCollegeParliSeason } from "@/lib/rankings/rankings-catalog-store";

const NO_STORE = { "Cache-Control": "no-store" };
const CACHED = { "Cache-Control": "public, max-age=1800, s-maxage=3600" };
const MAX_FIELD = 160;

function handleParam(value: string | null): string {
  let decoded = value ?? "";
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // A malformed escape is used as-is.
  }
  return decoded
    .trim()
    .toLowerCase()
    .replace(/^@/, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_FIELD);
}

async function loadCollegeSeasons(): Promise<(CollegeParliSeasonRankings | null)[]> {
  try {
    const db = await getDBFromContext();
    await ensureCollegeParliSeeded(db);
    const index = await readCollegeParliIndex(db);
    const seasons = index?.seasons ?? [];
    return Promise.all(seasons.map((season) => readCollegeParliSeason(db, season)));
  } catch (error) {
    console.error("[parli-profile] college parli read failed:", error instanceof Error ? error.message : String(error));
    return [];
  }
}

export async function GET(request: NextRequest) {
  const team = handleParam(request.nextUrl.searchParams.get("team"));
  const school = handleParam(request.nextUrl.searchParams.get("school"));
  if (!team && !school) {
    return NextResponse.json({ error: "team or school required" }, { status: 400, headers: NO_STORE });
  }

  const [{ seasons }, collegeSeasons] = await Promise.all([loadNpdlSeasons("parli-profile"), loadCollegeSeasons()]);
  const hsSeasons = NPDL_SEASONS.map((season) => seasons[season] ?? null);
  const body: ParliProfileResponse = {
    team: team ? findParliTeam(team, hsSeasons, collegeSeasons) : null,
    school: school ? findParliSchool(school, hsSeasons, collegeSeasons) : null,
  };
  return NextResponse.json(body, { headers: body.team || body.school ? CACHED : NO_STORE });
}
