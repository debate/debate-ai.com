/**
 * GET /api/rankings/ndt-history — every school's NDT history from D1
 * (`lib/rankings/ndt-school-history-store.ts`). When D1 is empty, or schools
 * exist without any `ndt_team_results` (a partial seed that cannot build
 * college all-time / GOAT), one-shot (re)seeds from the committed snapshot
 * (`/_data/ndt-school-history.json` via ASSETS, or the package JSON in
 * dev) so a post-migrate or incomplete deploy still returns data without a
 * manual `db:seed:rankings:d1`. An empty result after that is a 200 with
 * `schools: []` (no 503 spam); only a hard D1 failure is 503.
 */

import { NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { ensureNdtSchoolHistorySeeded } from "@/lib/rankings/ndt-school-history-seed";
import { readNdtSchoolHistory } from "@/lib/rankings/ndt-school-history-store";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const db = await getDBFromContext();
    try {
      await ensureNdtSchoolHistorySeeded(db);
    } catch (error) {
      // Seed is best-effort: a missing ASSETS binding or empty snapshot must
      // not turn every rankings page into a 503 when D1 simply has no rows.
      console.error(
        "[ndt-history] auto-seed failed:",
        error instanceof Error ? error.message : String(error),
      );
    }
    const schools = (await readNdtSchoolHistory(db)) ?? [];
    if (schools.length === 0) {
      return NextResponse.json(
        { source: "database", schools: [], error: "not seeded; run bun run db:seed:rankings" },
        { status: 200, headers: NO_STORE },
      );
    }
    return NextResponse.json(
      { source: "database", schools },
      { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } },
    );
  } catch (error) {
    console.error("[ndt-history] D1 read failed:", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { source: "database", schools: [], error: "database unavailable" },
      { status: 503, headers: NO_STORE },
    );
  }
}
