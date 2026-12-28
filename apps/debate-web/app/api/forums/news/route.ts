import { NextRequest, NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getForumAccess } from "@/lib/forums/access";
import { ensureForumNewsTables } from "@/lib/forums/ensure-news-tables";
import {
  decodeNewsCursor,
  insertForumNewsStory,
  listForumNewsStories,
} from "@/lib/forums/news-queries";
import { hydrateViewer } from "@/lib/forums/queries";
import { checkForumRateLimit } from "@/lib/forums/rate-limit";
import {
  parseNewsFeedLimit,
  parseNewsFeedSort,
  parseNewsFeedTopic,
  parseNewsSearchQuery,
  parseNewsSourceName,
  parseNewsSummary,
  parseNewsTitle,
  parseNewsTopic,
  parseNewsUrl,
} from "@debate-ai/comments/forums/news-validation";

/**
 * Forums News Feed API.
 *
 * GET  ?limit=&cursor=&topic=&sort=&q= — public list of debate stories with
 *   vote tallies and whether the viewer has upvoted each story.
 * POST { title, summary, url?, sourceName?, topic? } — shares a new story.
 *   Account-only (401 without a session), rate-limited (429).
 */

export const GET = withRouteErrors(
  "GET /api/forums/news",
  async (req: NextRequest) => {
    const params = req.nextUrl.searchParams;
    const limit = parseNewsFeedLimit(params.get("limit"));
    const sort = parseNewsFeedSort(params.get("sort"));

    const cursor = decodeNewsCursor(params.get("cursor"), sort);
    if (!cursor.ok) {
      return NextResponse.json({ error: cursor.error }, { status: 400 });
    }

    const topic = parseNewsFeedTopic(params.get("topic"));
    if (!topic.ok) {
      return NextResponse.json({ error: topic.error }, { status: 400 });
    }

    const q = parseNewsSearchQuery(params.get("q"));
    const db = await getDBFromContext();
    await ensureForumNewsTables(db);
    const { userId, canModerate } = await getForumAccess();

    const feed = await listForumNewsStories(db, {
      limit,
      cursor: cursor.value,
      viewerId: userId,
      canModerate,
      topic: topic.value,
      sort,
      q,
    });

    return NextResponse.json(feed);
  },
);

export const POST = withRouteErrors(
  "POST /api/forums/news",
  async (req: NextRequest) => {
    const { userId, canModerate } = await getForumAccess();
    if (!userId) {
      return NextResponse.json({ error: "Sign in to share a story." }, { status: 401 });
    }

    let payload: unknown;
    try {
      payload = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const raw = (payload ?? {}) as Record<string, unknown>;

    const title = parseNewsTitle(raw.title);
    if (!title.ok) {
      return NextResponse.json({ error: title.error }, { status: 400 });
    }

    const summary = parseNewsSummary(raw.summary);
    if (!summary.ok) {
      return NextResponse.json({ error: summary.error }, { status: 400 });
    }

    const url = parseNewsUrl(raw.url);
    if (!url.ok) {
      return NextResponse.json({ error: url.error }, { status: 400 });
    }

    const sourceName = parseNewsSourceName(raw.sourceName, url.value);
    if (!sourceName.ok) {
      return NextResponse.json({ error: sourceName.error }, { status: 400 });
    }

    const topic = parseNewsTopic(raw.topic);
    if (!topic.ok) {
      return NextResponse.json({ error: topic.error }, { status: 400 });
    }

    const db = await getDBFromContext();
    await ensureForumNewsTables(db);

    const allowed = await checkForumRateLimit(db, { userId, kind: "newsStory", canModerate });
    if (!allowed.ok) {
      return NextResponse.json({ error: allowed.error }, { status: allowed.status });
    }

    const viewer = await hydrateViewer(db, userId, canModerate);
    const story = await insertForumNewsStory(db, {
      id: crypto.randomUUID(),
      title: title.value,
      summary: summary.value,
      url: url.value,
      sourceName: sourceName.value,
      topic: topic.value,
      authorId: userId,
      authorName: viewer?.name ?? "Member",
    });

    return NextResponse.json({ ...story, viewer }, { status: 201 });
  },
);
