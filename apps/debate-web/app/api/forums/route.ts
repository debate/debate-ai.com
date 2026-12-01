import { NextRequest, NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getForumAccess } from "@/lib/forums/access";
import { decodeCursor, hydrateViewer, insertForumThread, listForumThreads } from "@/lib/forums/queries";
import { ensureForumTables } from "@/lib/forums/ensure-tables";
import { notifyForumPost } from "@/lib/forums/notify";
import { checkForumRateLimit } from "@/lib/forums/rate-limit";
import { isStaffOnlyCategory } from "@debate-ai/comments/forums/types";
import {
  parseFeedCategory,
  parseFeedLimit,
  parseFeedSort,
  parseSearchQuery,
  parseThreadBody,
  parseThreadCategory,
  parseThreadTitle,
} from "@debate-ai/comments/forums/validation";

/**
 * The forum feed, and the one way a thread is opened.
 *
 * GET  ?limit=&cursor=&category=&sort=&q= — a page of threads, each with its
 *   author, its live reply count, its likes, and whether it is pinned, locked
 *   or unread for the viewer, plus the channel's pinned threads (first page)
 *   and unread counts per channel. `category` narrows it to one channel
 *   (absent or `all` is every channel); `sort` is `active` (most recently
 *   posted to, the default), `new`, `top` or `unanswered`; `q` searches titles
 *   and opening posts. Public: a signed-out reader gets the whole feed and no
 *   composer.
 * POST { title, body, category? } — opens a thread, filed under `category`
 *   (General when absent). Account-only, 401 without a session; staff-only
 *   channels need a moderator (403); rate limited (429). Members @mentioned
 *   in the opening post are notified.
 *
 * The replies are not this route's business: they are comments on the `comments`
 * table keyed on the thread's id, read and written through
 * `/api/forums/:id/replies` (or the generic `/api/comments`).
 */

export const GET = withRouteErrors(
  "GET /api/forums",
  async (req: NextRequest) => {
    const params = req.nextUrl.searchParams;

    const limit = parseFeedLimit(params.get("limit"));

    // A cursor that cannot be decoded is a bad request, not an empty feed: a
    // client that silently got page one back would show the same threads twice
    // and have no way to tell that its position was lost.
    const cursor = decodeCursor(params.get("cursor"));
    if (!cursor.ok) {
      return NextResponse.json({ error: cursor.error }, { status: 400 });
    }

    const category = parseFeedCategory(params.get("category"));
    if (!category.ok) {
      return NextResponse.json({ error: category.error }, { status: 400 });
    }
    const sort = parseFeedSort(params.get("sort"));
    const q = parseSearchQuery(params.get("q"));

    const db = await getDBFromContext();
    await ensureForumTables(db);
    // A session lookup that throws must not take a public read down with it:
    // an anonymous reader is a normal reader, not a failed request.
    const { userId, canModerate } = await getForumAccess();

    const feed = await listForumThreads(db, {
      limit,
      cursor: cursor.value,
      viewerId: userId,
      canModerate,
      category: category.value,
      sort,
      q,
    });

    return NextResponse.json(feed);
  },
);

export const POST = withRouteErrors(
  "POST /api/forums",
  async (req: NextRequest) => {
    const { userId, canModerate } = await getForumAccess();
    if (!userId) {
      return NextResponse.json({ error: "Sign in to start a thread." }, { status: 401 });
    }

    let payload: unknown;
    try {
      payload = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const raw = (payload ?? {}) as Record<string, unknown>;

    // Checked in a fixed order, so the first thing wrong with a request is the
    // first thing the caller is told about — a missing title, rather than the
    // empty body further down the same object.
    const title = parseThreadTitle(raw.title);
    if (!title.ok) {
      return NextResponse.json({ error: title.error }, { status: 400 });
    }
    const body = parseThreadBody(raw.body);
    if (!body.ok) {
      return NextResponse.json({ error: body.error }, { status: 400 });
    }

    const category = parseThreadCategory(raw.category);
    if (!category.ok) {
      return NextResponse.json({ error: category.error }, { status: 400 });
    }
    if (isStaffOnlyCategory(category.value) && !canModerate) {
      return NextResponse.json({ error: "Only moderators can post in that channel." }, { status: 403 });
    }

    const db = await getDBFromContext();
    await ensureForumTables(db);

    const allowed = await checkForumRateLimit(db, { userId, kind: "thread", canModerate });
    if (!allowed.ok) {
      return NextResponse.json({ error: allowed.error }, { status: allowed.status });
    }

    const thread = await insertForumThread(db, {
      title: title.value,
      body: body.value,
      category: category.value,
      authorId: userId,
      id: crypto.randomUUID(),
    });

    await notifyForumPost(db, {
      threadId: thread.id,
      threadTitle: thread.title,
      body: thread.body,
      authorId: userId,
      authorName: thread.author.name,
    });

    return NextResponse.json({ ...thread, viewer: await hydrateViewer(db, userId, canModerate) }, { status: 201 });
  },
);
