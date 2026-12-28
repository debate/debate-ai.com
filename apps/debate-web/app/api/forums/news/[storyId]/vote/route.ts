import { NextRequest, NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { getUserId } from "@/lib/auth/session";
import { withRouteErrors } from "@/lib/api/route-errors";
import { ensureForumNewsTables } from "@/lib/forums/ensure-news-tables";
import { toggleForumNewsStoryVote } from "@/lib/forums/news-queries";

/**
 * Toggles the current user's upvote on a Forums News Feed story.
 *
 * POST — adds a vote if not voted, removes it if already voted, and returns
 * `{ storyId, voted, voteCount }` from the settled rows.
 */

export const POST = withRouteErrors(
  "POST /api/forums/news/[storyId]/vote",
  async (_req: NextRequest, { params }: { params: Promise<{ storyId: string }> }) => {
    const userId = await getUserId();
    if (!userId) {
      return NextResponse.json({ error: "Sign in to vote on stories." }, { status: 401 });
    }

    const { storyId } = await params;
    const db = await getDBFromContext();
    await ensureForumNewsTables(db);
    const result = await toggleForumNewsStoryVote(db, { storyId, userId });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 404 });
    }

    return NextResponse.json(result.value);
  },
);
