/**
 * @fileoverview Public lookup for inferred HS and college class years
 * (Freshman / Sophomore / Junior / Senior).
 *
 * `GET ?school=<name>&names=<a|b>` — guesses for the named debaters at that
 * school. Reads the admin-filled D1 cache first; when a name is missing and
 * `live=1` (default), scans recent Extinction seasons for that school only
 * (HS PF/LD/Policy and college policy).
 *
 * `GET ?school=<name>` — every stored guess for the school (no live fill).
 *
 * @module app/api/rankings/class-years/route
 */

import { NextRequest, NextResponse } from "next/server";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getDBFromContext } from "@/lib/database/context";
import { listHsClassYearsForSchool, resolveHsClassYears } from "@/lib/rankings/hs-class-year-sync";

export const GET = withRouteErrors("GET /api/rankings/class-years", async (req: NextRequest) => {
  const school = req.nextUrl.searchParams.get("school")?.trim() ?? "";
  if (!school) {
    return NextResponse.json({ error: "school is required." }, { status: 400 });
  }

  const namesRaw = req.nextUrl.searchParams.get("names")?.trim() ?? "";
  const live = req.nextUrl.searchParams.get("live") !== "0";
  const db = await getDBFromContext();

  if (!namesRaw) {
    const guesses = await listHsClassYearsForSchool(db, school);
    return NextResponse.json({ school, guesses });
  }

  const names = namesRaw
    .split("|")
    .map((n) => n.trim())
    .filter(Boolean)
    .slice(0, 8);
  if (names.length === 0) {
    return NextResponse.json({ error: "names must list at least one debater." }, { status: 400 });
  }

  const guesses = await resolveHsClassYears(db, school, names, { live });
  return NextResponse.json({ school, guesses });
});
