import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getDBFromContext } from "@/lib/database/context";
import {
  DEBATER_ACTIVITY_KINDS,
  DEBATER_ACTIVITY_LABELS,
  loadDebaterLevelActivity,
} from "@/lib/admin/debater-level-activity";

/**
 * Admin report: how many of each Debater Level activity each signed-in
 * debater has done, from the account-synced `debaterLevel` tool records.
 */
export async function GET() {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const db = await getDBFromContext();
  const debaters = await loadDebaterLevelActivity(db);

  return NextResponse.json(
    {
      activityKinds: DEBATER_ACTIVITY_KINDS.map((kind) => ({
        kind,
        label: DEBATER_ACTIVITY_LABELS[kind],
      })),
      debaters,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
