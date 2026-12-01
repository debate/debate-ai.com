import { NextRequest, NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getForumAccess } from "@/lib/forums/access";
import { getForumThread, hydrateViewer } from "@/lib/forums/queries";
import { deleteForumThread, updateForumThread } from "@/lib/forums/moderation";
import { ensureForumTables } from "@/lib/forums/ensure-tables";
import { parseThreadId, parseThreadUpdate } from "@debate-ai/comments/forums/validation";

/**
 * One forum thread.
 *
 * GET — its title, its opening post whole (the feed sends only an excerpt),
 *   its author, reactions, how many replies are left to read, and the viewer
 *   (with `canModerate`). Public, and read without a session — a thread is as
 *   readable as the feed row that links to it.
 * PATCH { title?, body?, category?, pinned?, locked? } — an author's edit or
 *   a moderator's action; who may change which field is decided per field in
 *   `lib/forums/moderation.ts`.
 * DELETE — removes the thread (soft delete). Its author, or a moderator.
 *
 * The replies are fetched separately, from `/api/forums/:id/replies`.
 */

type Context = { params: Promise<{ threadId: string }> };

export const GET = withRouteErrors(
  "GET /api/forums/[threadId]",
  async (_req: NextRequest, context: Context) => {
    const { threadId } = await context.params;

    const parsed = parseThreadId(threadId);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const db = await getDBFromContext();
    await ensureForumTables(db);
    const { userId, canModerate } = await getForumAccess();
    const thread = await getForumThread(db, { threadId: parsed.value, viewerId: userId });

    // One answer for "no such thread" and "the author removed it": a reader
    // following an old link learns the same thing either way, and a removed
    // thread does not confirm it once existed.
    if (!thread) {
      return NextResponse.json({ error: "That thread no longer exists." }, { status: 404 });
    }

    return NextResponse.json({ ...thread, viewer: await hydrateViewer(db, userId, canModerate) });
  },
);

export const PATCH = withRouteErrors(
  "PATCH /api/forums/[threadId]",
  async (req: NextRequest, context: Context) => {
    const { userId, canModerate } = await getForumAccess();
    if (!userId) {
      return NextResponse.json({ error: "Sign in to change threads." }, { status: 401 });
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
    const update = parseThreadUpdate((payload ?? {}) as Record<string, unknown>);
    if (!update.ok) {
      return NextResponse.json({ error: update.error }, { status: 400 });
    }

    const db = await getDBFromContext();
    await ensureForumTables(db);
    const result = await updateForumThread(db, { threadId: parsedId.value, update: update.value, userId, canModerate });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ ...result.value, viewer: await hydrateViewer(db, userId, canModerate) });
  },
);

export const DELETE = withRouteErrors(
  "DELETE /api/forums/[threadId]",
  async (_req: NextRequest, context: Context) => {
    const { userId, canModerate } = await getForumAccess();
    if (!userId) {
      return NextResponse.json({ error: "Sign in to delete threads." }, { status: 401 });
    }

    const { threadId } = await context.params;
    const parsedId = parseThreadId(threadId);
    if (!parsedId.ok) {
      return NextResponse.json({ error: parsedId.error }, { status: 400 });
    }

    const db = await getDBFromContext();
    await ensureForumTables(db);
    const result = await deleteForumThread(db, { threadId: parsedId.value, userId, canModerate });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(result.value);
  },
);
