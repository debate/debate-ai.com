/**
 * @fileoverview The admin "Detect & summarize last two speeches" batch job:
 * newest rounds first, detect when untimed, summarize the last two closing
 * speeches (no Alternatives).
 *
 * `GET` returns the panel's counts. `POST` runs one page and returns the
 * cursor for the next; the caller loops until `done`. See
 * `lib/videos/closing-speech-summaries-batch.ts`.
 *
 * @module app/api/admin/videos/closing-speech-summaries/route
 */

import { NextRequest, NextResponse } from "next/server";
import { getStaffAccess } from "@/lib/auth/admin";
import { getUserId } from "@/lib/auth/session";
import { getCorpusDBFromContext } from "@/lib/database/context";
import { describeError } from "@/lib/database/errors";
import { resolveProviderKey } from "@/lib/ai/provider-key";
import {
  getClosingSpeechSummariesStats,
  processClosingSpeechSummariesPage,
} from "@/lib/videos/closing-speech-summaries-batch";

/** Detect + up to two summaries per round, so a couple of rounds per request. */
const DEFAULT_LIMIT = 1;
const MAX_LIMIT = 3;

/** Whether a key is available, and whether it is the admin's own. */
function keyStatus(req: NextRequest) {
  const key = resolveProviderKey(req);
  return { aiConfigured: key !== null, ownKey: key?.own === true };
}

/** Counts for the panel's status line. */
export async function GET(req: NextRequest) {
  const { isAdmin } = await getStaffAccess();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const db = await getCorpusDBFromContext();
    return NextResponse.json({
      ...(await getClosingSpeechSummariesStats(db)),
      ...keyStatus(req),
    });
  } catch (error) {
    console.error("Failed to load closing speech summaries stats:", describeError(error), error);
    return NextResponse.json(
      { error: "Failed to load stats", details: describeError(error) },
      { status: 500 },
    );
  }
}

/**
 * Runs one page.
 *
 * Body: `{ afterId?: string, limit?: number }`.
 */
export async function POST(req: NextRequest) {
  const { isAdmin } = await getStaffAccess();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const userId = await getUserId();
  if (!userId) {
    return NextResponse.json({ error: "Sign in again to run this." }, { status: 401 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    // An empty body runs the first page.
  }

  const providerKey = resolveProviderKey(req);
  if (!providerKey) {
    return NextResponse.json(
      { error: "No AI key: add your own in Settings → General, or set OPENROUTER_API_KEY on the server." },
      { status: 503 },
    );
  }

  const afterId = typeof body.afterId === "string" && body.afterId ? body.afterId : null;
  const limit = Math.min(MAX_LIMIT, Math.max(1, Math.trunc(Number(body.limit) || DEFAULT_LIMIT)));

  try {
    const db = await getCorpusDBFromContext();
    return NextResponse.json(
      await processClosingSpeechSummariesPage(db, providerKey, userId, { afterId, limit }),
    );
  } catch (error) {
    console.error("Failed to run closing speech summaries batch:", describeError(error), error);
    return NextResponse.json(
      { error: "Failed to run Detect & summarize last two", details: describeError(error) },
      { status: 500 },
    );
  }
}
