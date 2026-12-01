import { NextRequest, NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getForumAccess } from "@/lib/forums/access";
import { ensureForumTables } from "@/lib/forums/ensure-tables";
import { notifyForumPost } from "@/lib/forums/notify";
import { checkForumRateLimit } from "@/lib/forums/rate-limit";
import { createForumReply, listForumReplies } from "@/lib/forums/replies";
import { parseThreadId } from "@debate-ai/comments/forums/validation";
import { parseCommentBody, parseParentId } from "@debate-ai/webview/lib/comments/validation";

/**
 * A thread's replies.
 *
 * GET — every reply, oldest first and flat (each names its `parentId`), with
 *   reactions, likes, edit and delete stamps, plus the viewer and whether the
 *   thread is locked. Public.
 * POST { body, parentId? } — posts a reply, optionally answering another reply
 *   in the same thread. Account-only (401); refused on a locked thread unless
 *   the poster moderates (403); rate limited (429). Notifies @mentioned
 *   members, the thread's author and the author of the reply being answered.
 *
 * Replies are `comments` rows (`resource_type = 'thread'`), so this route and
 * `/api/comments` read and write the same data.
 */

type Context = { params: Promise<{ threadId: string }> };

export const GET = withRouteErrors(
  "GET /api/forums/[threadId]/replies",
  async (_req: NextRequest, context: Context) => {
    const { threadId } = await context.params;
    const parsed = parseThreadId(threadId);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const db = await getDBFromContext();
    await ensureForumTables(db);
    const { userId, canModerate } = await getForumAccess();
    const replies = await listForumReplies(db, { threadId: parsed.value, viewerId: userId, canModerate });
    if (!replies) {
      return NextResponse.json({ error: "That thread no longer exists." }, { status: 404 });
    }
    return NextResponse.json(replies);
  },
);

export const POST = withRouteErrors(
  "POST /api/forums/[threadId]/replies",
  async (req: NextRequest, context: Context) => {
    const { userId, canModerate } = await getForumAccess();
    if (!userId) {
      return NextResponse.json({ error: "Sign in to reply." }, { status: 401 });
    }

    const { threadId } = await context.params;
    const parsedId = parseThreadId(threadId);
    if (!parsedId.ok) {
      return NextResponse.json({ error: parsedId.error }, { status: 400 });
    }

    let payload: unknown;
    try {
      payload = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    const raw = (payload ?? {}) as Record<string, unknown>;
    const body = parseCommentBody(raw.body);
    if (!body.ok) {
      return NextResponse.json({ error: body.error }, { status: 400 });
    }
    const parentId = parseParentId(raw.parentId);
    if (!parentId.ok) {
      return NextResponse.json({ error: parentId.error }, { status: 400 });
    }

    const db = await getDBFromContext();
    await ensureForumTables(db);

    const allowed = await checkForumRateLimit(db, { userId, kind: "reply", canModerate });
    if (!allowed.ok) {
      return NextResponse.json({ error: allowed.error }, { status: allowed.status });
    }

    const result = await createForumReply(db, {
      threadId: parsedId.value,
      parentId: parentId.value,
      body: body.value,
      authorId: userId,
      canModerate,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const { reply, threadTitle, threadAuthorId, parentAuthorId } = result.value;
    await notifyForumPost(db, {
      threadId: parsedId.value,
      threadTitle,
      replyId: reply.id,
      body: reply.body,
      authorId: userId,
      authorName: reply.author.name,
      threadAuthorId,
      parentAuthorId,
    });

    return NextResponse.json(reply, { status: 201 });
  },
);
