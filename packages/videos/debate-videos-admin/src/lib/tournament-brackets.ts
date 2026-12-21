/**
 * Matches a round video to a tournament on College Debate Results (college
 * policy) or Tabroom (high school Policy, PF, LD, Parliamentary), then loads
 * that tournament's elimination bracket.
 *
 * Matching reuses the same conservative name rules as "Look up results":
 * one tournament when the name and season settle it, otherwise not found or
 * ambiguous. Teams are not required — a bracket belongs to the tournament,
 * not to one pairing. Nothing here reads captions, transcripts or recordings.
 *
 * College Debate Results is a public JSON API. Tabroom's tournament list is
 * public. Published rounds and round results need a Tabroom session; when
 * that API answers 401/403, the bracket is read from Tabroom's public
 * results instead of asking the viewer to sign in.
 */

import {
  COLLEGE_RESULTS_API,
  COLLEGE_RESULTS_SITE,
  pickTournament,
  roundKey,
  seasonFor,
  type CollegeTournament,
} from "./college-results";
import { pickHsTournament, TABROOM_API, TABROOM_SITE, TabroomAuthError, type TabroomTourn } from "./hs-results";
import { seasonDateRange } from "./tabroom-results";
import { eventFitsBracketStyle, loadTabroomPublicBracket } from "./tabroom-public-brackets";

export { TabroomAuthError };

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** College policy. */
export const COLLEGE_STYLE = 4;
/** High school Policy, PF, LD and Parliamentary. */
export const TABROOM_STYLES = [1, 2, 3, 8] as const;

export type BracketSource = "college" | "tabroom";
export type BracketMatchStatus = "matched" | "not_found" | "ambiguous" | "error";

export interface BracketMatchQuery {
  style?: number | null;
  tournament: string;
  seasonYear?: number | null;
  publishedAt?: string | null;
}

export interface BracketMatch {
  status: BracketMatchStatus;
  message: string;
  source: BracketSource | null;
  tournamentId: number | null;
  tournamentName: string | null;
  url: string | null;
  candidates: { id: number; name: string; startDate: string | null }[];
}

export interface BracketDebate {
  aff: string;
  neg: string;
  decision: string | null;
  winnerSide: "aff" | "neg" | null;
}

export interface BracketRound {
  label: string;
  debates: BracketDebate[];
}

export interface TournamentBracket {
  source: BracketSource;
  tournamentId: number;
  tournamentName: string;
  url: string;
  rounds: BracketRound[];
}

const ELIM_ORDER = ["triples", "doubles", "octas", "quarters", "semis", "final"];

const emptyMatch = (status: BracketMatchStatus, message: string, source: BracketSource | null = null): BracketMatch => ({
  status,
  message,
  source,
  tournamentId: null,
  tournamentName: null,
  url: null,
  candidates: [],
});

/** Which results site a video's style looks up, or null when neither covers it. */
export function bracketSourceForStyle(style?: number | null): BracketSource | null {
  if (style === COLLEGE_STYLE) return "college";
  if (style != null && (TABROOM_STYLES as readonly number[]).includes(style)) return "tabroom";
  return null;
}

async function getJson<T>(fetcher: FetchLike, url: string, auth = false): Promise<T> {
  const res = await fetcher(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (auth && (res.status === 401 || res.status === 403)) throw new TabroomAuthError(url, res.status);
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return (await res.json()) as T;
}

async function collegeSeasonTournaments(fetcher: FetchLike, season: string): Promise<CollegeTournament[]> {
  const first = await getJson<{ results?: CollegeTournament[]; total_pages?: number }>(
    fetcher,
    `${COLLEGE_RESULTS_API}/tournaments?season=${encodeURIComponent(season)}&page=1`,
  );
  const all = [...(first.results ?? [])];
  const pages = Math.min(first.total_pages ?? 1, 10);
  for (let page = 2; page <= pages; page++) {
    const next = await getJson<{ results?: CollegeTournament[] }>(
      fetcher,
      `${COLLEGE_RESULTS_API}/tournaments?season=${encodeURIComponent(season)}&page=${page}`,
    );
    all.push(...(next.results ?? []));
  }
  return all;
}

async function tabroomSeasonTournaments(fetcher: FetchLike, season: string): Promise<TabroomTourn[]> {
  const range = seasonDateRange(season);
  if (!range) return [];
  const all: TabroomTourn[] = [];
  for (let page = 0; page < 12; page++) {
    const query = new URLSearchParams({
      startAfter: range.startAfter,
      startBefore: range.startBefore,
      publishedResults: "true",
      limit: "500",
      offset: String(page * 500),
      fields: "id,name,start,state",
    });
    const got = await getJson<TabroomTourn[]>(fetcher, `${TABROOM_API}/rest/tourns?${query}`);
    if (!Array.isArray(got)) break;
    all.push(...got);
    if (got.length < 500) break;
  }
  return all;
}

function collegeUrl(id: number): string {
  return `${COLLEGE_RESULTS_SITE}/tournaments/${id}`;
}

function tabroomUrl(id: number): string {
  return `${TABROOM_SITE}/index/tourn/results/index.mhtml?tourn_id=${id}`;
}

/**
 * Finds the tournament a round video belongs to. Never throws for "not found";
 * network failures do throw.
 */
export async function matchVideoTournament(query: BracketMatchQuery, fetcher: FetchLike = fetch): Promise<BracketMatch> {
  const source = bracketSourceForStyle(query.style ?? null);
  if (!source) return emptyMatch("not_found", "This format has no College Debate Results or Tabroom bracket.");
  if (!query.tournament.trim()) return emptyMatch("not_found", "Fill in the tournament first.", source);
  const season = seasonFor(query.seasonYear, query.publishedAt);
  if (!season) return emptyMatch("not_found", "Set the published date so the season is known.", source);

  if (source === "college") {
    const listed = await collegeSeasonTournaments(fetcher, season);
    const candidates = pickTournament(query.tournament, listed, query.publishedAt);
    if (candidates.length === 0) {
      return emptyMatch("not_found", `No ${season} tournament on College Debate Results matches "${query.tournament}".`, source);
    }
    if (candidates.length > 1) {
      return {
        ...emptyMatch("ambiguous", `"${query.tournament}" matches ${candidates.length} tournaments in ${season} — refusing to guess.`, source),
        candidates: candidates.map((t) => ({ id: t.id, name: t.display_name ?? t.name, startDate: t.start_date })),
      };
    }
    const tournament = candidates[0];
    return {
      status: "matched",
      message: `Matched ${tournament.display_name ?? tournament.name} on College Debate Results.`,
      source,
      tournamentId: tournament.id,
      tournamentName: tournament.display_name ?? tournament.name,
      url: collegeUrl(tournament.id),
      candidates: [],
    };
  }

  const listed = await tabroomSeasonTournaments(fetcher, season);
  const candidates = pickHsTournament(query.tournament, listed, query.publishedAt);
  if (candidates.length === 0) {
    return emptyMatch("not_found", `No ${season} tournament on Tabroom with published results matches "${query.tournament}".`, source);
  }
  if (candidates.length > 1) {
    return {
      ...emptyMatch("ambiguous", `"${query.tournament}" matches ${candidates.length} tournaments in ${season} — refusing to guess.`, source),
      candidates: candidates.map((t) => ({ id: t.id, name: t.name, startDate: t.start })),
    };
  }
  const tournament = candidates[0];
  return {
    status: "matched",
    message: `Matched ${tournament.name} on Tabroom.`,
    source,
    tournamentId: tournament.id,
    tournamentName: tournament.name,
    url: tabroomUrl(tournament.id),
    candidates: [],
  };
}

function winnerFromDecision(decision: string | null | undefined): "aff" | "neg" | null {
  const text = (decision ?? "").trim().toUpperCase();
  if (/^AFF/.test(text)) return "aff";
  if (/^NEG/.test(text)) return "neg";
  return null;
}

function elimRank(label: string): number {
  const key = roundKey(label);
  const index = key ? ELIM_ORDER.indexOf(key) : -1;
  return index === -1 ? ELIM_ORDER.length : index;
}

function sortRounds(rounds: BracketRound[]): BracketRound[] {
  return [...rounds].sort((a, b) => elimRank(a.label) - elimRank(b.label) || a.label.localeCompare(b.label));
}

interface CollegeElimRow {
  round?: string | null;
  round_name?: string | null;
  aff_team?: string | null;
  neg_team?: string | null;
  decision?: string | null;
}

interface CollegeRoundSummary {
  round_number: string;
  round_type: string;
}

interface CollegeRoundRow {
  aff_team: string | null;
  neg_team: string | null;
  decision: string | null;
}

/** The college tournament's elimination bracket from College Debate Results. */
export async function loadCollegeBracket(
  tournamentId: number,
  tournamentName: string,
  fetcher: FetchLike = fetch,
): Promise<TournamentBracket> {
  const grouped = new Map<string, BracketDebate[]>();
  const elims = await getJson<CollegeElimRow[]>(fetcher, `${COLLEGE_RESULTS_API}/tournaments/${tournamentId}/elims`).catch(() => []);
  for (const row of Array.isArray(elims) ? elims : []) {
    const aff = row.aff_team?.trim();
    const neg = row.neg_team?.trim();
    if (!aff || !neg) continue;
    const label = (row.round_name || row.round || "Elim").trim();
    const debates = grouped.get(label) ?? [];
    debates.push({ aff, neg, decision: row.decision ?? null, winnerSide: winnerFromDecision(row.decision) });
    grouped.set(label, debates);
  }
  if (grouped.size === 0) {
    const summaries = await getJson<CollegeRoundSummary[]>(fetcher, `${COLLEGE_RESULTS_API}/tournaments/${tournamentId}/rounds`);
    for (const summary of Array.isArray(summaries) ? summaries : []) {
      const key = roundKey(summary.round_number);
      if (summary.round_type !== "elim" && (!key || key.startsWith("round "))) continue;
      const rows = await getJson<CollegeRoundRow[]>(
        fetcher,
        `${COLLEGE_RESULTS_API}/tournaments/${tournamentId}/rounds/${encodeURIComponent(summary.round_number)}`,
      );
      const debates: BracketDebate[] = [];
      for (const row of Array.isArray(rows) ? rows : []) {
        const aff = row.aff_team?.trim();
        const neg = row.neg_team?.trim();
        if (!aff || !neg) continue;
        debates.push({ aff, neg, decision: row.decision ?? null, winnerSide: winnerFromDecision(row.decision) });
      }
      if (debates.length) grouped.set(summary.round_number, debates);
    }
  }
  return {
    source: "college",
    tournamentId,
    tournamentName,
    url: collegeUrl(tournamentId),
    rounds: sortRounds([...grouped.entries()].map(([label, debates]) => ({ label, debates }))),
  };
}

interface TabroomInvite {
  name?: string;
  Events?: { id: number; abbr?: string | null; name?: string | null; type?: string | null }[];
}

interface TabroomRoundRow {
  id: number;
  type?: string | null;
  name: number;
  label?: string | null;
  Event?: { abbr?: string | null; name?: string | null; type?: string | null };
}

interface TabroomSection {
  bye?: number | boolean | null;
  Entries?: Record<string, { code?: string | null; name?: string | null; side?: string | number | null; Ballots?: Record<string, { winloss?: string | null }> }>;
  Judges?: Record<string, unknown>;
}

interface TabroomResults {
  label?: string | null;
  name?: number;
  Event?: { Settings?: { affLabel?: string; negLabel?: string } };
  Sections?: Record<string, TabroomSection>;
}

function tabroomSide(side: string | number | null | undefined, affLabel = "Aff", negLabel = "Neg"): "aff" | "neg" | null {
  if (side === 1 || side === "1") return "aff";
  if (side === 2 || side === "2") return "neg";
  const text = String(side ?? "").trim().toLowerCase();
  if (text === affLabel.toLowerCase() || text === "aff" || text === "pro" || text === "gov") return "aff";
  if (text === negLabel.toLowerCase() || text === "neg" || text === "con" || text === "opp") return "neg";
  return null;
}

function tabroomWinner(section: TabroomSection, affLabel = "Aff", negLabel = "Neg"): { winnerSide: "aff" | "neg" | null; decision: string | null } {
  const entries = Object.values(section.Entries ?? {});
  const aff = entries.find((e) => tabroomSide(e.side, affLabel, negLabel) === "aff");
  const neg = entries.find((e) => tabroomSide(e.side, affLabel, negLabel) === "neg");
  if (!aff || !neg) return { winnerSide: null, decision: null };
  let affWins = 0;
  let negWins = 0;
  const judgeIds = new Set([...Object.keys(section.Judges ?? {}), ...Object.keys(aff.Ballots ?? {}), ...Object.keys(neg.Ballots ?? {})]);
  for (const id of judgeIds) {
    const affBallot = aff.Ballots?.[id]?.winloss?.toUpperCase();
    const negBallot = neg.Ballots?.[id]?.winloss?.toUpperCase();
    const affWon = affBallot === "W" || negBallot === "L";
    const negWon = negBallot === "W" || affBallot === "L";
    if (affWon === negWon) continue;
    if (affWon) affWins++;
    else negWins++;
  }
  if (affWins === negWins) return { winnerSide: null, decision: null };
  const winnerSide = affWins > negWins ? "aff" : "neg";
  const decision = `${winnerSide.toUpperCase()} ${Math.max(affWins, negWins)}-${Math.min(affWins, negWins)}`;
  return { winnerSide, decision };
}

function isElimRound(round: TabroomRoundRow): boolean {
  if (round.type === "elim" || round.type === "final") return true;
  const key = roundKey(round.label);
  return !!key && !key.startsWith("round ");
}

/**
 * The Tabroom tournament's elimination bracket for the video's format.
 * A 401/403 from the signed-in API falls back to public Tabroom results.
 */
export async function loadTabroomBracket(
  tournamentId: number,
  tournamentName: string,
  style: number | null | undefined,
  fetcher: FetchLike = fetch,
): Promise<TournamentBracket> {
  try {
    return await loadTabroomApiBracket(tournamentId, tournamentName, style, fetcher);
  } catch (error) {
    if (!(error instanceof TabroomAuthError)) throw error;
    return loadTabroomPublicBracket(tournamentId, tournamentName, style, fetcher);
  }
}

async function loadTabroomApiBracket(
  tournamentId: number,
  tournamentName: string,
  style: number | null | undefined,
  fetcher: FetchLike,
): Promise<TournamentBracket> {
  const invite = await getJson<TabroomInvite>(fetcher, `${TABROOM_API}/rest/tourns/${tournamentId}/invite`);
  const rounds = await getJson<TabroomRoundRow[]>(fetcher, `${TABROOM_API}/rest/tourns/${tournamentId}/rounds`, true);
  const events = (invite.Events ?? []).filter((event) => eventFitsBracketStyle(event, style));
  const allowed = new Set(events.map((event) => event.abbr).filter(Boolean));
  const elimRounds = (Array.isArray(rounds) ? rounds : []).filter((round) => {
    if (!isElimRound(round)) return false;
    if (allowed.size === 0) return eventFitsBracketStyle(round.Event ?? {}, style);
    return !!round.Event?.abbr && allowed.has(round.Event.abbr);
  });

  const grouped: BracketRound[] = [];
  for (const round of elimRounds) {
    const abbr = round.Event?.abbr;
    if (!abbr) continue;
    let results: TabroomResults | null = null;
    try {
      results = await getJson<TabroomResults>(
        fetcher,
        `${TABROOM_API}/pages/invite/${tournamentId}/${encodeURIComponent(abbr)}/${encodeURIComponent(String(round.name))}/results`,
        true,
      );
    } catch (error) {
      if (error instanceof TabroomAuthError) throw error;
      continue;
    }
    const affLabel = results?.Event?.Settings?.affLabel ?? "Aff";
    const negLabel = results?.Event?.Settings?.negLabel ?? "Neg";
    const debates: BracketDebate[] = [];
    for (const section of Object.values(results?.Sections ?? {})) {
      if (section.bye) continue;
      const entries = Object.values(section.Entries ?? {});
      const aff = entries.find((e) => tabroomSide(e.side, affLabel, negLabel) === "aff");
      const neg = entries.find((e) => tabroomSide(e.side, affLabel, negLabel) === "neg");
      const affName = (aff?.code || aff?.name || "").trim();
      const negName = (neg?.code || neg?.name || "").trim();
      if (!affName || !negName) continue;
      const decided = tabroomWinner(section, affLabel, negLabel);
      debates.push({ aff: affName, neg: negName, decision: decided.decision, winnerSide: decided.winnerSide });
    }
    if (debates.length) grouped.push({ label: results?.label || round.label || `Round ${round.name}`, debates });
  }

  return {
    source: "tabroom",
    tournamentId,
    tournamentName: invite.name || tournamentName,
    url: tabroomUrl(tournamentId),
    rounds: sortRounds(grouped),
  };
}

/** Loads the matched tournament's bracket from the site that owns it. */
export async function loadTournamentBracket(
  match: Pick<BracketMatch, "source" | "tournamentId" | "tournamentName">,
  style: number | null | undefined,
  fetcher: FetchLike = fetch,
): Promise<TournamentBracket | null> {
  if (!match.source || !match.tournamentId || !match.tournamentName) return null;
  if (match.source === "college") return loadCollegeBracket(match.tournamentId, match.tournamentName, fetcher);
  return loadTabroomBracket(match.tournamentId, match.tournamentName, style, fetcher);
}
