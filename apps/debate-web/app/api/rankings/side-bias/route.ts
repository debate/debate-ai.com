/**
 * GET /api/rankings/side-bias — championship side-bias counts from D1.
 */

import { NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { readSideBiasDataset } from "@/lib/rankings/rankings-catalog-store";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const db = await getDBFromContext();
    const dataset = await readSideBiasDataset(db);
    if (!dataset) {
      return NextResponse.json(
        { source: "database", dataset: null, error: "not seeded; run bun run db:seed:rankings" },
        { status: 200, headers: NO_STORE },
      );
    }
    return NextResponse.json(
      { source: "database", dataset },
      { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } },
    );
  } catch (error) {
    console.error("[side-bias]", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { source: "database", dataset: null, error: "database unavailable" },
      { status: 503, headers: NO_STORE },
    );
  }
}
