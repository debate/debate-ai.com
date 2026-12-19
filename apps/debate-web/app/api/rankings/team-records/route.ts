/**
 * GET /api/rankings/team-records?dataset=&school=&team=&teamCode=&season=
 *
 * Finds the team on College Debate Results and Tabroom and returns one line
 * per major tournament, newest first. `refresh=1` skips the short public
 * cache so the team page's Sync button re-reads both sources.
 *
 * Tabroom round results need the site's signed-in session (`tabroomFetch`).
 * A source failure is returned on `sources`, not as a 5xx, so the team page
 * can keep the rest of its sections.
 */

import { NextRequest, NextResponse } from "next/server";
import { lookupTeamRecords, teamRecordsSeasonYear } from "@debate-ai/rankings";
import { tabroomFetch } from "@/lib/judge-paradigms/tabroom";

const MAX_FIELD = 120;
const NO_STORE = { "Cache-Control": "no-store" };
const CACHED = { "Cache-Control": "public, max-age=300, s-maxage=3600" };

export async function GET(request: NextRequest) {
  const params = new URL(request.url).searchParams;
  const text = (key: string) => (params.get(key) ?? "").trim().slice(0, MAX_FIELD);
  const school = text("school");
  const team = text("team");
  const dataset = text("dataset");
  if (!school || !team || !dataset) {
    return NextResponse.json({ error: "school, team and dataset required" }, { status: 400, headers: NO_STORE });
  }
  const seasonRaw = Number.parseInt(params.get("season") ?? "", 10);
  const seasonYear = Number.isFinite(seasonRaw) && seasonRaw > 2000 ? seasonRaw : teamRecordsSeasonYear();
  const refresh = params.get("refresh") === "1";
  const debaters = text("debaters")
    .split("|")
    .map((name) => name.trim())
    .filter(Boolean);

  try {
    const result = await lookupTeamRecords(
      {
        school,
        team,
        dataset,
        teamCode: text("teamCode") || null,
        debaters: debaters.length ? debaters : null,
        seasonYear,
      },
      { tabroom: tabroomFetch(), college: fetch },
    );
    return NextResponse.json(result, { headers: refresh ? NO_STORE : CACHED });
  } catch (error) {
    console.error("[team-records]", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      {
        school,
        team,
        dataset,
        sources: [
          { source: "college-results", status: "error", matchedAs: null, error: "lookup failed" },
          { source: "tabroom", status: "error", matchedAs: null, error: "lookup failed" },
        ],
        tournaments: [],
        error: "lookup failed",
      },
      { status: 200, headers: NO_STORE },
    );
  }
}

/** Same lookup as GET, with caching off — the team page Sync button. */
export async function POST(request: NextRequest) {
  const url = new URL(request.url);
  url.searchParams.set("refresh", "1");
  return GET(new NextRequest(url, request));
}
