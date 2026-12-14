import { NextRequest, NextResponse } from "next/server";
import { searchOnboardingSchools } from "@/lib/onboarding/school-search";

/**
 * Fuzzy school search for signup onboarding: US News / Niche academic schools
 * (`@debate-ai/school-rank`) plus debate ranking school names.
 *
 * GET `?q=` — required query, min 1 character after trim.
 * Optional `limit` (1–30, default 12).
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q") ?? "";
  if (!q.trim()) {
    return NextResponse.json({ results: [] });
  }
  const rawLimit = Number(req.nextUrl.searchParams.get("limit") ?? "12");
  const limit = Number.isFinite(rawLimit) ? rawLimit : 12;
  return NextResponse.json({ results: searchOnboardingSchools(q, limit) });
}
