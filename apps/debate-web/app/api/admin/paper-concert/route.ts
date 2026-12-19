/**
 * @fileoverview Admin Paper concert: stored Google Doc URLs, update checks,
 * QwkSearch scrape, MDX + RefDoc publish.
 *
 * GET — stored docs and last check / publish status
 * POST `{ action: "check" }` — scrape and hash; do not publish
 * POST `{ action: "ingest", force? }` — convert and publish changed papers
 * POST `{ action: "save-url", id, url }` — replace a stored Google Doc URL
 *
 * @module app/api/admin/paper-concert/route
 */

import { NextRequest, NextResponse } from "next/server";
import { qwksearchOrigin } from "@debate-ai/qwksearch/lib/connect";
import { getStaffAccess } from "@/lib/auth/admin";
import { getDBFromContext } from "@/lib/database/context";
import { getEnv } from "@/lib/env";
import { qwkSearchClient } from "@/lib/qwksearch/api-client";
import { checkPaperConcert, getPaperConcertStatus, ingestPaperConcert } from "@/lib/paper-concert/run";
import { updatePaperConcertUrl } from "@/lib/paper-concert/store";

function qwk() {
  return qwkSearchClient(qwksearchOrigin(getEnv("QWKSEARCH_ORIGIN")), {
    apiKey: getEnv("QWKSEARCH_API_KEY")?.trim() || undefined,
  });
}

export async function GET() {
  const { canEditContent } = await getStaffAccess();
  if (!canEditContent) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const db = await getDBFromContext();
  return NextResponse.json(await getPaperConcertStatus(db));
}

export async function POST(request: NextRequest) {
  const { canEditContent } = await getStaffAccess();
  if (!canEditContent) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const db = await getDBFromContext();
  let body: { action?: unknown; paperId?: unknown; force?: unknown; id?: unknown; url?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const paperId = typeof body.paperId === "string" ? body.paperId : undefined;

  try {
    if (body.action === "check") {
      return NextResponse.json(await checkPaperConcert(db, qwk(), paperId));
    }
    if (body.action === "ingest") {
      return NextResponse.json(await ingestPaperConcert(db, qwk(), { paperId, force: body.force === true }));
    }
    if (body.action === "save-url") {
      if (typeof body.id !== "string" || typeof body.url !== "string") {
        return NextResponse.json({ error: "id and url are required" }, { status: 400 });
      }
      const row = await updatePaperConcertUrl(db, body.id, body.url);
      return NextResponse.json({ ok: true, doc: { id: row.id, url: row.url } });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "paper_concert_failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  return NextResponse.json(
    { error: 'Provide { action: "check" | "ingest" | "save-url" }.' },
    { status: 400 },
  );
}
