/**
 * GET /api/rankings/ndt-history — every school's NDT history from D1
 * (`lib/rankings/ndt-school-history-store.ts`). One-shot seed from
 * `packages/debate-rankings/data/ndt-school-history.json` via
 * `bun run db:seed:rankings`; runtime has no JSON fallback.
 */

import { NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { readNdtSchoolHistory } from "@/lib/rankings/ndt-school-history-store";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const schools = await readNdtSchoolHistory(await getDBFromContext());
    if (!schools) {
      return NextResponse.json(
        { source: "database", schools: null, error: "not seeded; run bun run db:seed:rankings" },
        { status: 503, headers: NO_STORE },
      );
    }
    return NextResponse.json(
      { source: "database", schools },
      { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } },
    );
  } catch (error) {
    console.error("[ndt-history] D1 read failed:", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { source: "database", schools: null, error: "database unavailable" },
      { status: 503, headers: NO_STORE },
    );
  }
}
