/**
 * @fileoverview Admin approve path for discovered debate topics: merges
 * selected candidates into modern `debate_topic_years` rows (same store
 * `/api/rankings/topics` and `/topics` already use).
 *
 * `POST { candidates: TopicCandidate[] }` → `{ approved, years }`.
 *
 * @module app/api/admin/topics/approve/route
 */

import { NextRequest, NextResponse } from "next/server";
import type { DebateTopicYear } from "@debate-ai/rankings/src/topics/debate-topics";
import {
  applyApprovedTopicCandidates,
  sanitizeApproveCandidate,
  type TopicCandidate,
} from "@/lib/admin/topic-discovery";
import { getAdminAccess } from "@/lib/auth/admin";
import { getDBFromContext } from "@/lib/database/context";
import {
  readDebateTopicYears,
  upsertModernDebateTopicYear,
} from "@/lib/rankings/rankings-catalog-store";

export async function POST(request: NextRequest) {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  let body: { candidates?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Expected a JSON body with candidates." }, { status: 400 });
  }

  const rawList = Array.isArray(body.candidates) ? body.candidates : null;
  if (!rawList || rawList.length === 0) {
    return NextResponse.json({ error: "Select at least one topic to approve." }, { status: 400 });
  }

  const approved: TopicCandidate[] = [];
  for (const row of rawList) {
    const candidate = sanitizeApproveCandidate(row);
    if (candidate) approved.push(candidate);
  }
  if (approved.length === 0) {
    return NextResponse.json({ error: "No valid topic candidates in the request." }, { status: 400 });
  }

  try {
    const db = await getDBFromContext();
    const existing = ((await readDebateTopicYears(db, "modern")) ?? []) as DebateTopicYear[];
    const merged = applyApprovedTopicCandidates(existing, approved);
    const touchedYears = [...new Set(approved.map((c) => c.year))];
    for (const year of touchedYears) {
      const row = merged.find((entry) => Number(entry.year) === year);
      if (!row) continue;
      await upsertModernDebateTopicYear(db, year, row as unknown as Record<string, unknown>);
    }
    return NextResponse.json(
      {
        approved: approved.length,
        years: touchedYears.sort((a, b) => b - a),
        topics: merged.filter((entry) => touchedYears.includes(Number(entry.year))),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[admin/topics/approve]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
