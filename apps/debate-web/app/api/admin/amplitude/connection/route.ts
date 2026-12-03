import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getAmplitudeConnectionStatus } from "@/lib/admin/amplitude-users";

/**
 * Admin debug for the Monthly users card: which Amplitude env bindings this
 * Worker has and whether a short Dashboard REST probe succeeds. Never returns
 * key or secret values — only presence flags and the probe outcome.
 */
export async function GET() {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const status = await getAmplitudeConnectionStatus();
  return NextResponse.json(status, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
