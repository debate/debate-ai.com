import { NextRequest, NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { getUserId } from "@/lib/auth/session";
import { saveOnboardingSchoolOrTeam } from "@/lib/onboarding/queries";

/**
 * Saves the school or team name chosen during first-login onboarding onto
 * `user_settings.my_team_profile` (school field).
 *
 * POST `{ name: string }` → `{ schoolOrTeamName }`.
 */
export async function POST(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) {
    return NextResponse.json({ error: "Sign in to save your school or team." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = (body as { name?: unknown })?.name;
  if (typeof name !== "string" || !name.trim()) {
    return NextResponse.json({ error: "Provide a school or team name." }, { status: 400 });
  }

  try {
    const result = await saveOnboardingSchoolOrTeam(await getDBFromContext(), userId, name);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save school or team." },
      { status: 400 },
    );
  }
}
