import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getCorpusDBFromContext } from "@/lib/database/context";
import {
  BRACKET_LIST_STATUSES,
  fillTournamentBrackets,
  listTournamentBracketRows,
} from "@/lib/videos/fill-tournament-brackets";

/** Lists round videos by bracket-match outcome. Mirrors the app route. */
export async function GET(request: Request) {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const requested = (new URL(request.url).searchParams.get("status") ?? "not_found").split(",").map((s) => s.trim());
  const statuses = requested.filter((s) => (BRACKET_LIST_STATUSES as readonly string[]).includes(s));
  try {
    const db = await getCorpusDBFromContext();
    return NextResponse.json(await listTournamentBracketRows(db, statuses.length ? statuses : ["not_found"]));
  } catch (error) {
    console.error("Error listing tournament brackets:", error);
    return NextResponse.json({ error: "Failed to list tournament brackets" }, { status: 500 });
  }
}

/** Matches one batch of round videos to tournament brackets. Mirrors the app route. */
export async function POST(request: Request) {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as { since?: unknown };
  const since = typeof body?.since === "number" && Number.isFinite(body.since) ? body.since : 0;

  try {
    const db = await getCorpusDBFromContext();
    const result = await fillTournamentBrackets(db, { since });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Error matching tournament brackets:", error);
    const err = error as Error & { cause?: unknown };
    const cause = err.cause instanceof Error ? err.cause.message : undefined;
    return NextResponse.json(
      { error: "Failed to match tournament brackets", details: cause ?? err.message?.slice(0, 500) },
      { status: 500 },
    );
  }
}
