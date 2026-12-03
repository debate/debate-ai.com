import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getDBFromContext } from "@/lib/database/context";
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { videos } from "@/lib/database/schema";
import { tabroomFetch } from "@/lib/judge-paradigms/tabroom";
import { cacheDecision, cachedDecision, liveDecisionLookup, resolveRoundDecision } from "@/lib/videos/round-decision";
import { judgesListedInDecision } from "@debate-ai/videos/src/lib/decision-summary";
import type { RoundDecision } from "@debate-ai/videos/src/lib/round-decision";

/**
 * The judges of one round and which of them squirreled, for video-card
 * "Reveal decision". Same sources as `/api/videos/decision`: the
 * `results_judges` column, names embedded in `judge_decision`, or a live
 * Tabroom / College Debate Results lookup when the round is lookable.
 *
 * Query parameters:
 * - `id` — the YouTube video id
 *
 * Responds `{ judges: string | null, squirrels: string | null }`:
 * comma-separated names; squirrels `""` for a unanimous decision and null
 * when unknown.
 */
export async function GET(request: NextRequest) {
  const id = (new URL(request.url).searchParams.get("id") ?? "").trim().slice(0, 64);
  if (!id) return NextResponse.json({ judges: null, squirrels: null });

  try {
    const cached = cachedDecision(id);
    if (cached) return respondPanel(panelFromDecision(cached), true);

    const db = await getDBFromContext();
    await ensureTableColumns(db, videos).catch(() => undefined);
    const [row] = await db
      .select({
        style: videos.style,
        tournament: videos.tournament,
        roundLevel: videos.roundLevel,
        affTeam: videos.affTeam,
        negTeam: videos.negTeam,
        seasonYear: videos.seasonYear,
        publishedAt: videos.publishedAt,
        affWin: videos.affWin,
        judgeDecision: videos.judgeDecision,
        resultsJudges: videos.resultsJudges,
        resultsSquirrels: videos.resultsSquirrels,
      })
      .from(videos)
      .where(eq(videos.videoId, id))
      .limit(1);
    if (!row) return respondPanel({ judges: null, squirrels: null }, true);

    if (row.resultsJudges?.trim()) {
      return respondPanel({ judges: row.resultsJudges, squirrels: row.resultsSquirrels ?? null }, true);
    }

    const fromDecision = judgesListedInDecision(row.judgeDecision);
    if (fromDecision.judges) {
      return respondPanel(fromDecision, true);
    }

    const { decision, settled } = await resolveRoundDecision(
      { ...row, seasonYear: row.seasonYear || null },
      liveDecisionLookup({ tabroomFetch: () => tabroomFetch() as never }),
    );
    if (settled) cacheDecision(id, decision);
    return respondPanel(panelFromDecision(decision), settled);
  } catch (error) {
    console.error("Failed to load round judges", error);
    return NextResponse.json({ error: "Failed to load round judges" }, { status: 500 });
  }
}

/** Compact panel strings the card's `JudgeVotes` already understands. */
function panelFromDecision(decision: RoundDecision): { judges: string | null; squirrels: string | null } {
  if (decision.judges.length === 0) return { judges: null, squirrels: null };
  const sidesKnown = decision.judges.every((judge) => judge.side !== null);
  const squirrels = decision.judges.filter((judge) => judge.squirreled).map((judge) => judge.name);
  return {
    judges: decision.judges.map((judge) => (judge.squirreled ? `${judge.name}*` : judge.name)).join(", "),
    squirrels: sidesKnown ? (squirrels.length > 0 ? squirrels.join(", ") : "") : null,
  };
}

function respondPanel(panel: { judges: string | null; squirrels: string | null }, cacheable: boolean) {
  return NextResponse.json(panel, {
    headers: {
      "Cache-Control": cacheable
        ? "public, max-age=300, stale-while-revalidate=3600"
        : "no-store",
    },
  });
}
