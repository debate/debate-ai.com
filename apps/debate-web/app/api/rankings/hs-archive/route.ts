/**
 * GET /api/rankings/hs-archive — the high school policy tournament archive
 * (the3nr, 1982-83 to 2014-15) from D1 (`lib/rankings/hs-archive-store.ts`).
 *
 * - `?team=<handle>`: that team's lines, one per tournament.
 * - `?school=<school handle>`: every line of the school, for its season dropdown.
 * - `?season=<ending year>`: every line of one season.
 * - otherwise: every school (for the school search) and every season.
 *
 * An empty D1 is seeded from the committed file on the first request. A seed
 * failure is logged and the request answers from whatever D1 holds.
 */

import { NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import {
  ensureHsArchiveSeeded,
  readHsArchiveSchool,
  readHsArchiveSchools,
  readHsArchiveSeason,
  readHsArchiveSeasons,
  readHsArchiveTeam,
} from "@/lib/rankings/hs-archive-store";

const NO_STORE = { "Cache-Control": "no-store" };
const CACHED = { "Cache-Control": "public, max-age=3600, s-maxage=86400" };
const MAX_FIELD = 160;

/** A handle as the page passes it: lowercase letters, digits and dashes. */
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

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    const db = await getDBFromContext();
    try {
      await ensureHsArchiveSeeded(db);
    } catch (error) {
      console.error("[hs-archive] seed failed:", error instanceof Error ? error.message : String(error));
    }

    const team = handleParam(params.get("team"));
    if (params.has("team")) {
      if (!team) return NextResponse.json({ error: "team required" }, { status: 400, headers: NO_STORE });
      return NextResponse.json({ team, lines: await readHsArchiveTeam(db, team) }, { headers: CACHED });
    }

    const school = handleParam(params.get("school"));
    if (params.has("school")) {
      if (!school) return NextResponse.json({ error: "school required" }, { status: 400, headers: NO_STORE });
      return NextResponse.json({ school, lines: await readHsArchiveSchool(db, school) }, { headers: CACHED });
    }

    if (params.has("season")) {
      const year = Number.parseInt(params.get("season") ?? "", 10);
      if (!Number.isFinite(year) || year < 1900 || year > 2100) {
        return NextResponse.json({ error: "season must be a season's ending year" }, { status: 400, headers: NO_STORE });
      }
      return NextResponse.json({ season: year, lines: await readHsArchiveSeason(db, year) }, { headers: CACHED });
    }

    const [schools, seasons] = await Promise.all([readHsArchiveSchools(db), readHsArchiveSeasons(db)]);
    return NextResponse.json({ schools, seasons }, { headers: CACHED });
  } catch (error) {
    console.error("[hs-archive] D1 read failed:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "database unavailable" }, { status: 503, headers: NO_STORE });
  }
}
