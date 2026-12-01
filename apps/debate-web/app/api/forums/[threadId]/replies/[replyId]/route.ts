import { NextRequest, NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getForumAccess } from "@/lib/forums/access";
import { ensureForumTables } from "@/lib/forums/ensure-tables";
import { deleteForumReply, editForumReply } from "@/lib/forums/replies";
import { parseThreadId } from "@debate-ai/comments/forums/validation";
import { isCommentId, parseCommentBody } from "@debate-ai/webview/lib/comments/validation";

/**
 * One reply in a thread.
 *
 * PATCH { body } — rewrites the reply. Its author only; not on a locked
 *   thread unless they moderate.
 * DELETE — removes it (soft delete: the replies under it stay). Its author,
 *   or a moderator.
 */

type Context = { params: Promise<{ threadId: string; replyId: string }> };

async function readIds(context: Context) {
  const { threadId, replyId } = await context.params;
  const thread = parseThreadId(threadId);
  if (!thread.ok) return { error: thread.error } as const;
  if (!isCommentId(replyId)) return { error: "That is not a reply." } as const;
  return { threadId: thread.value, replyId } as const;
}

export const PATCH = withRouteErrors(
  "PATCH /api/forums/[threadId]/replies/[replyId]",
  async (req: NextRequest, context: Context) => {
    const { userId, canModerate } = await getForumAccess();
    if (!userId) {
      return NextResponse.json({ error: "Sign in to edit your replies." }, { status: 401 });
    }
    const ids = await readIds(context);
    if ("error" in ids) {
      return NextResponse.json({ error: ids.error }, { status: 400 });
    }

    let payload: unknown;
    try {
      payload = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    const body = parseCommentBody(((payload ?? {}) as Record<string, unknown>).body);
    if (!body.ok) {
      return NextResponse.json({ error: body.error }, { status: 400 });
    }

    const db = await getDBFromContext();
    await ensureForumTables(db);
    const result = await editForumReply(db, { ...ids, body: body.value, userId, canModerate });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result.value);
  },
);

export const DELETE = withRouteErrors(
  "DELETE /api/forums/[threadId]/replies/[replyId]",
  async (_req: NextRequest, context: Context) => {
    const { userId, canModerate } = await getForumAccess();
    if (!userId) {
      return NextResponse.json({ error: "Sign in to delete replies." }, { status: 401 });
    }
    const ids = await readIds(context);
    if ("error" in ids) {
      return NextResponse.json({ error: ids.error }, { status: 400 });
    }

    const db = await getDBFromContext();
    await ensureForumTables(db);
    const result = await deleteForumReply(db, { ...ids, userId, canModerate });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result.value);
  },
);
