/**
 * GET /api/rankings/topics — modern + legacy debate topics from D1.
 */

import { NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { readAllDebateTopics, readDebateChampions } from "@/lib/rankings/rankings-catalog-store";

const NO_STORE = { "Cache-Control": "no-store" };
const CACHED = { "Cache-Control": "public, max-age=3600, s-maxage=86400" };

export async function GET() {
  try {
    const db = await getDBFromContext();
    const [topics, champions] = await Promise.all([readAllDebateTopics(db), readDebateChampions(db)]);
    if (!topics) {
      return NextResponse.json(
        { source: "database", topics: [], champions: champions ?? [], error: "not seeded; run bun run db:seed:rankings" },
        { status: 200, headers: NO_STORE },
      );
    }
    return NextResponse.json(
      {
        source: "database",
        topics: topics.modern,
        legacy: {
          ld: topics.legacyLd,
          ndt: topics.legacyNdt,
          policy: topics.legacyPolicy,
        },
        champions: champions ?? [],
      },
      { headers: CACHED },
    );
  } catch (error) {
    console.error("[rankings/topics]", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { source: "database", topics: [], champions: [], error: "database unavailable" },
      { status: 503, headers: NO_STORE },
    );
  }
}
