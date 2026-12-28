import { NextRequest, NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getForumAccess } from "@/lib/forums/access";
import { ensureForumNewsTables } from "@/lib/forums/ensure-news-tables";
import { deleteForumNewsStory, getForumNewsStory } from "@/lib/forums/news-queries";
import { parseNewsStoryId } from "@debate-ai/comments/forums/news-validation";

/**
 * Single Forums News Feed story endpoint.
 *
 * GET    — reads one story with its current vote tally and viewer vote flag.
 * DELETE — soft-deletes a story (author or moderator only).
 */

export const GET = withRouteErrors(
  "GET /api/forums/news/[storyId]",
  async (_req: NextRequest, { params }: { params: Promise<{ storyId: string }> }) => {
    const { storyId } = await params;
    const id = parseNewsStoryId(storyId);
    if (!id.ok) {
      return NextResponse.json({ error: id.error }, { status: 404 });
    }

    const db = await getDBFromContext();
    await ensureForumNewsTables(db);
    const { userId } = await getForumAccess();
    const story = await getForumNewsStory(db, { storyId: id.value, viewerId: userId });

    if (!story) {
      return NextResponse.json({ error: "That story no longer exists." }, { status: 404 });
    }

    return NextResponse.json(story);
  },
);

export const DELETE = withRouteErrors(
  "DELETE /api/forums/news/[storyId]",
  async (_req: NextRequest, { params }: { params: Promise<{ storyId: string }> }) => {
    const { userId, canModerate } = await getForumAccess();
    if (!userId) {
      return NextResponse.json({ error: "Sign in to remove a story." }, { status: 401 });
    }

    const { storyId } = await params;
    const db = await getDBFromContext();
    await ensureForumNewsTables(db);
    const result = await deleteForumNewsStory(db, { storyId, userId, canModerate });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return new NextResponse(null, { status: 204 });
  },
);
