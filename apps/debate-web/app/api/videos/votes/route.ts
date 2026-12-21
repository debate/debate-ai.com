import { NextResponse, type NextRequest } from "next/server";
import { getCorpusDBFromContext, getDBFromContext } from "@/lib/database/context";
import { getUserId, getUserIdOrUnavailable } from "@/lib/auth/session";
import { withRouteErrors } from "@/lib/api/route-errors";
import { parseRoundVoteBody } from "@debate-ai/videos/src/lib/round-video-vote";
import { castRoundVideoVote, getRoundVideoVotes, videoAllowsVotes } from "@/lib/videos/round-video-votes";

/**
 * Community votes on a round or redo video.
 *
 * GET `?id=` — Aff/Neg tally, readable signed out. A signed-in reader also
 * gets their own ballot (`myVote`) back. Other viewers' reasons and ids are
 * never included.
 *
 * PUT `{ id, side, reason }` — casts or replaces the signed-in user's ballot.
 * Lectures are refused. The reason is stored and returned only to its author.
 */

export const GET = withRouteErrors("GET /api/videos/votes", async (req: NextRequest) => {
  const id = (req.nextUrl.searchParams.get("id") ?? "").trim().slice(0, 64);
  if (!id) return NextResponse.json({ error: "Name the video." }, { status: 400 });

  const corpus = await getCorpusDBFromContext();
  if (!(await videoAllowsVotes(corpus, id))) {
    return NextResponse.json({ error: "This video does not take votes." }, { status: 404 });
  }

  const userId = await getUserId();
  const db = await getDBFromContext();
  return NextResponse.json(await getRoundVideoVotes(db, id, userId), {
    headers: { "Cache-Control": "no-store" },
  });
});

export const PUT = withRouteErrors("PUT /api/videos/votes", async (req: NextRequest) => {
  const userId = await getUserIdOrUnavailable();
  if (!userId) {
    return NextResponse.json({ error: "Sign in to vote." }, { status: 401 });
  }
  const parsed = parseRoundVoteBody(await req.json().catch(() => null));
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const corpus = await getCorpusDBFromContext();
  if (!(await videoAllowsVotes(corpus, parsed.videoId))) {
    return NextResponse.json({ error: "This video does not take votes." }, { status: 404 });
  }

  const db = await getDBFromContext();
  return NextResponse.json(
    await castRoundVideoVote(db, {
      videoId: parsed.videoId,
      userId,
      side: parsed.side,
      reason: parsed.reason,
    }),
    { headers: { "Cache-Control": "no-store" } },
  );
});
