import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getDBFromContext } from "@/lib/database/context";
import { ensureTournamentRegistrationTables } from "@/lib/tournament-registrations/ensure-tables";
import { deleteRegistration, listRegistrations } from "@/lib/tournament-registrations/store";

/**
 * Admin list of Debate AI site-side tournament registrations (admins only).
 *
 * GET            — newest registrations; optional `?tournId=N` filter.
 * DELETE ?id=…   — removes one registration.
 */

export async function GET(request: Request) {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const tournRaw = new URL(request.url).searchParams.get("tournId");
  let tournId: number | undefined;
  if (tournRaw != null && tournRaw !== "") {
    const n = Number(tournRaw);
    if (!Number.isInteger(n) || n <= 0) {
      return NextResponse.json({ error: "tournId must be a positive integer." }, { status: 400 });
    }
    tournId = n;
  }

  const db = await getDBFromContext();
  await ensureTournamentRegistrationTables(db);
  return NextResponse.json(
    { registrations: await listRegistrations(db, tournId) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(request: Request) {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const id = new URL(request.url).searchParams.get("id")?.trim() ?? "";
  if (!id) return NextResponse.json({ error: "id is required." }, { status: 400 });

  const db = await getDBFromContext();
  await ensureTournamentRegistrationTables(db);
  const removed = await deleteRegistration(db, id);
  if (!removed) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
