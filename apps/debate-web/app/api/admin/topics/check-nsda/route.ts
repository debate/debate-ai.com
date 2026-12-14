/**
 * @fileoverview Admin "Check NSDA topics": scrape speechanddebate.org/topics,
 * LLM-extract structured candidates, diff against D1 `debate_topic_years`.
 *
 * `POST` → `{ candidates, extractedCount, matchedCount, existingYears, warnings, sourceUrl, pageTextChars }`.
 * Does not auto-insert — approve stays on `/api/admin/topics/approve`.
 *
 * @module app/api/admin/topics/check-nsda/route
 */

import { NextRequest, NextResponse } from "next/server";
import { checkNsdaTopicsAgainstCatalog } from "@/lib/admin/nsda-topics-check";
import { ownThenSharedKeys } from "@/lib/ai/provider-key";
import { getAdminAccess } from "@/lib/auth/admin";
import { getDBFromContext } from "@/lib/database/context";
import { readDebateTopicYears } from "@/lib/rankings/rankings-catalog-store";

export async function POST(request: NextRequest) {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const db = await getDBFromContext();
    const existing = (await readDebateTopicYears(db, "modern")) ?? [];
    const result = await checkNsdaTopicsAgainstCatalog({
      existing,
      keys: ownThenSharedKeys(request),
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[admin/topics/check-nsda]", message);
    const status = /not configured|AI features|Could not read topic text/i.test(message) ? 503 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
