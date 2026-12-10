import { NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { readDebateTournaments } from "@/lib/rankings/rankings-catalog-store";

export async function GET() {
  try {
    const db = await getDBFromContext();
    const tournaments = (await readDebateTournaments(db)) ?? [];
    return NextResponse.json({
      tournaments,
      total: tournaments.length,
    });
  } catch (error) {
    console.error("[tournaments]", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "database unavailable" }, { status: 503 });
  }
}
