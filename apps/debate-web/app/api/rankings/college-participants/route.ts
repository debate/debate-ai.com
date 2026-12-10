/**
 * GET /api/rankings/college-participants — College Debate Results name matches from D1.
 */

import { NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { readCollegeParticipants } from "@/lib/rankings/rankings-catalog-store";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const db = await getDBFromContext();
    const participants = await readCollegeParticipants(db);
    if (!participants) {
      return NextResponse.json(
        { source: "database", participants: [], error: "not seeded; run bun run db:seed:rankings" },
        { status: 200, headers: NO_STORE },
      );
    }
    return NextResponse.json(
      { source: "database", participants },
      { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } },
    );
  } catch (error) {
    console.error("[college-participants]", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { source: "database", participants: [], error: "database unavailable" },
      { status: 503, headers: NO_STORE },
    );
  }
}
