/**
 * @fileoverview Loads the tournament bracket for one round video: the saved
 * match when the admin fill has run, otherwise a live name match. Tabroom
 * brackets need the site session; when that is missing, Parliamentary rounds
 * fall back to the stored NPDL Tabroom payloads.
 * @module lib/videos/load-video-bracket
 */

import { eq } from "drizzle-orm";
import {
  loadTournamentBracket,
  matchVideoTournament,
  TabroomAuthError,
  type BracketMatch,
  type TournamentBracket,
} from "@debate-ai/videos-admin/src/lib/tournament-brackets";
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { videos } from "@/lib/database/schema";
import { tabroomFetch } from "@/lib/judge-paradigms/tabroom";
import { readParliRoundsSeason } from "@/lib/rankings/rankings-catalog-store";
import { seasonFor } from "@debate-ai/videos-admin/src/lib/college-results";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export interface VideoBracketResponse {
  status: "matched" | "not_found" | "ambiguous" | "needs_auth" | "error";
  message: string;
  match: BracketMatch | null;
  bracket: TournamentBracket | null;
}

function npdlSeasonLabel(seasonYear?: number | null, publishedAt?: string | null): string | null {
  const season = seasonFor(seasonYear, publishedAt);
  if (!season) return null;
  return `${season.slice(0, 4)}-${season.slice(-2)}`;
}

async function parliFallback(
  db: Db,
  tournamentId: number,
  seasonYear: number | null,
  publishedAt: string | null,
): Promise<TournamentBracket | null> {
  const season = npdlSeasonLabel(seasonYear, publishedAt);
  if (!season) return null;
  const stored = await readParliRoundsSeason(db, season).catch(() => null);
  const tournament = stored?.tournaments.find((row) => String(row.id) === String(tournamentId));
  if (!tournament) return null;
  const rounds = (tournament.events ?? [])
    .flatMap((event) => event.rounds ?? [])
    .filter((round) => round.elim)
    .map((round) => ({
      label: round.label,
      debates: (round.pairings ?? [])
        .filter((pairing) => pairing.gov && pairing.opp)
        .map((pairing) => ({
          aff: pairing.gov,
          neg: pairing.opp,
          decision: pairing.winner === "gov" ? "GOV" : pairing.winner === "opp" ? "OPP" : null,
          winnerSide: pairing.winner === "gov" ? ("aff" as const) : pairing.winner === "opp" ? ("neg" as const) : null,
        })),
    }))
    .filter((round) => round.debates.length > 0);
  if (rounds.length === 0) return null;
  return {
    source: "tabroom",
    tournamentId,
    tournamentName: tournament.name,
    url: `https://www.tabroom.com/index/tourn/results/index.mhtml?tourn_id=${tournamentId}`,
    rounds,
  };
}

/** Resolves one video's tournament bracket for the watch page. */
export async function loadVideoBracket(db: Db, videoId: string): Promise<VideoBracketResponse> {
  await ensureTableColumns(db, videos).catch(() => undefined);
  const [row] = await db
    .select({
      style: videos.style,
      source: videos.source,
      tournament: videos.tournament,
      seasonYear: videos.seasonYear,
      publishedAt: videos.publishedAt,
      bracketStatus: videos.bracketStatus,
      bracketSource: videos.bracketSource,
      bracketTournamentId: videos.bracketTournamentId,
      resultsTournamentId: videos.resultsTournamentId,
    })
    .from(videos)
    .where(eq(videos.videoId, videoId))
    .limit(1);
  if (!row || row.source !== "round" || !row.tournament) {
    return { status: "not_found", message: "This video has no tournament to match.", match: null, bracket: null };
  }

  const collegeFetch = fetch;
  const hsFetch = tabroomFetch();
  let match: BracketMatch;
  if (row.bracketStatus === "matched" && row.bracketTournamentId && (row.bracketSource === "college" || row.bracketSource === "tabroom")) {
    match = {
      status: "matched",
      message: "Matched tournament.",
      source: row.bracketSource,
      tournamentId: row.bracketTournamentId,
      tournamentName: row.tournament,
      url: null,
      candidates: [],
    };
  } else if (row.bracketStatus && row.bracketStatus !== "matched" && row.bracketStatus !== "error") {
    return {
      status: row.bracketStatus === "ambiguous" ? "ambiguous" : "not_found",
      message: row.bracketStatus === "ambiguous" ? "The tournament name matches more than one event." : "No tournament bracket matched this video.",
      match: null,
      bracket: null,
    };
  } else {
    try {
      match = await matchVideoTournament(
        {
          style: row.style,
          tournament: row.tournament,
          seasonYear: row.seasonYear || null,
          publishedAt: row.publishedAt,
        },
        row.style === 4 ? collegeFetch : hsFetch,
      );
    } catch (error) {
      return {
        status: "error",
        message: error instanceof Error ? error.message : "Could not match the tournament.",
        match: null,
        bracket: null,
      };
    }
  }

  if (match.status !== "matched") {
    return { status: match.status === "ambiguous" ? "ambiguous" : "not_found", message: match.message, match, bracket: null };
  }

  try {
    const bracket = await loadTournamentBracket(match, row.style, match.source === "college" ? collegeFetch : hsFetch);
    if (bracket && !bracket.tournamentName) bracket.tournamentName = match.tournamentName ?? row.tournament;
    return { status: "matched", message: match.message, match, bracket };
  } catch (error) {
    if (error instanceof TabroomAuthError && match.tournamentId) {
      const fallback = row.style === 8 ? await parliFallback(db, match.tournamentId, row.seasonYear || null, row.publishedAt) : null;
      if (fallback) {
        return { status: "matched", message: "Showing the stored Parliamentary bracket.", match, bracket: fallback };
      }
      return {
        status: "needs_auth",
        message: "Tabroom needs a signed-in session to load this bracket. Save a Tabroom login under Admin → Service logins.",
        match,
        bracket: null,
      };
    }
    return {
      status: "error",
      message: error instanceof Error ? error.message : "Could not load the bracket.",
      match,
      bracket: null,
    };
  }
}
