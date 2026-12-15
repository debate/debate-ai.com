import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getCorpusDBFromContext, getDBFromContext } from "@/lib/database/context";
import { loadOverviewEstimates } from "@/lib/admin/overview-estimates";

/**
 * Admin Overview estimate strip — hosted tournaments, guest uniques, judges,
 * and rankings roster sizes. Admins only. Measured where D1/rankings data
 * exists; otherwise `source: "estimate"` with an honest description.
 */
export async function GET() {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const [db, corpusDb] = await Promise.all([getDBFromContext(), getCorpusDBFromContext()]);
  const estimates = await loadOverviewEstimates(db as never, corpusDb as never);
  return NextResponse.json(estimates, { headers: { "Cache-Control": "no-store" } });
}
