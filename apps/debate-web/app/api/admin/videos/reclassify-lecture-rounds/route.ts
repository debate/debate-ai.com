import { NextResponse, type NextRequest } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getCorpusDBFromContext } from "@/lib/database/context";
import { describeError } from "@/lib/database/errors";
import { reclassifyLectureRounds } from "@/lib/videos/reclassify-lecture-rounds";

/**
 * Clears leftover lecture categories on styled rounds and promotes
 * high-confidence tournament titles still filed as lectures into Rounds.
 *
 * Body: `{ after?, limit?, dryRun?, mode? }`. `mode` is `clear-hybrids`,
 * `promote-rounds`, or `all` (default). One page per call; repeat with
 * `after: nextCursor` until `nextCursor` is `null`. See
 * `lib/videos/reclassify-lecture-rounds.ts`.
 */
export async function POST(req: NextRequest) {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const mode =
    body.mode === "clear-hybrids" || body.mode === "promote-rounds" || body.mode === "all"
      ? body.mode
      : "all";

  try {
    const db = await getCorpusDBFromContext();
    const result = await reclassifyLectureRounds(db, {
      after: typeof body.after === "string" ? body.after : null,
      limit: typeof body.limit === "number" ? body.limit : undefined,
      dryRun: body.dryRun === true,
      mode,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Failed to reclassify lecture rounds:", describeError(error), error);
    return NextResponse.json(
      { error: "Failed to reclassify lecture rounds", details: describeError(error) },
      { status: 500 },
    );
  }
}
