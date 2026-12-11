import { NextResponse, type NextRequest } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getCorpusDBFromContext } from "@/lib/database/context";
import { describeError } from "@/lib/database/errors";
import { reclassifyUnsortedLectures } from "@/lib/videos/reclassify-unsorted-lectures";

/**
 * Re-files Miscellaneous / unsorted lectures with {@link classifyLecture}.
 *
 * Body: `{ after?, limit?, dryRun? }`. One page per call; repeat with
 * `after: nextCursor` until `nextCursor` is `null`. See
 * `lib/videos/reclassify-unsorted-lectures.ts`.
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

  try {
    const db = await getCorpusDBFromContext();
    const result = await reclassifyUnsortedLectures(db, {
      after: typeof body.after === "string" ? body.after : null,
      limit: typeof body.limit === "number" ? body.limit : undefined,
      dryRun: body.dryRun === true,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Failed to reclassify lectures:", describeError(error), error);
    return NextResponse.json(
      { error: "Failed to reclassify lectures", details: describeError(error) },
      { status: 500 },
    );
  }
}
