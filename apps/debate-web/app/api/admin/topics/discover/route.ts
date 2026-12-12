/**
 * @fileoverview Admin "Find new topics": QwkSearch research + LLM candidates
 * for LD / PF / Policy (HS + college) that are not yet in `debate_topic_years`.
 *
 * `POST` → `{ candidates, searches, existingYears, warnings }`.
 *
 * @module app/api/admin/topics/discover/route
 */

import { NextRequest, NextResponse } from "next/server";
import { qwksearchOrigin } from "@debate-ai/qwksearch/lib/connect";
import { discoverNewTopics } from "@/lib/admin/topic-discovery";
import { ownThenSharedKeys } from "@/lib/ai/provider-key";
import { getAdminAccess } from "@/lib/auth/admin";
import { getDBFromContext } from "@/lib/database/context";
import { getEnv } from "@/lib/env";
import { qwkSearchClient } from "@/lib/qwksearch/api-client";
import { readDebateTopicYears } from "@/lib/rankings/rankings-catalog-store";

export async function POST(request: NextRequest) {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const db = await getDBFromContext();
    const existing = (await readDebateTopicYears(db, "modern")) ?? [];
    const qwk = qwkSearchClient(qwksearchOrigin(getEnv("QWKSEARCH_ORIGIN")), {
      apiKey: getEnv("QWKSEARCH_API_KEY")?.trim() || undefined,
    });
    const result = await discoverNewTopics({
      existing,
      qwk,
      keys: ownThenSharedKeys(request),
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[admin/topics/discover]", message);
    const status = /not configured|AI features/i.test(message) ? 503 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
