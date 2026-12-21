/**
 * Loads a high school elimination bracket from Tabroom's public results
 * when the signed-in JSON API answers 401/403.
 *
 * Classic results pages (`/index/tourn/results/…`) are tried first. When
 * Tabroom redirects those pages to login, the public tournament backup
 * (`/api/download_data.mhtml?tourn_id=`) still carries published elim
 * pairings and win/loss ballots, with no session. Only entry codes, sides,
 * and ballot wins are kept — not judge names, speaker points, or comments.
 */

import { roundKey } from "./college-results";
import { TABROOM_SITE } from "./hs-results";
import { eventMatchesStyle } from "./tabroom-results";
import type { BracketDebate, BracketRound, TournamentBracket } from "./tournament-brackets";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const ELIM_ORDER = ["triples", "doubles", "octas", "quarters", "semis", "final"];

/** A public Tabroom URL that did not return a usable bracket. */
export class TabroomPublicError extends Error {
  readonly url: string;
  readonly status: number;

  constructor(url: string, status: number, reason: string) {
    super(`${url} returned ${status}: ${reason}`);
    this.name = "TabroomPublicError";
    this.url = url;
    this.status = status;
  }
}

export function tabroomResultsIndexUrl(tournamentId: number): string {
  return `${TABROOM_SITE}/index/tourn/results/index.mhtml?tourn_id=${tournamentId}`;
}

export function tabroomDownloadUrl(tournamentId: number): string {
  return `${TABROOM_SITE}/api/download_data.mhtml?tourn_id=${tournamentId}`;
}

function elimRank(label: string): number {
  const key = roundKey(label.replace(/^[A-Za-z0-9-]+\s+/, "")) ?? roundKey(label);
  const index = key ? ELIM_ORDER.indexOf(key) : -1;
  return index === -1 ? ELIM_ORDER.length : index;
}

function sortRounds(rounds: BracketRound[]): BracketRound[] {
  return [...rounds].sort((a, b) => elimRank(a.label) - elimRank(b.label) || a.label.localeCompare(b.label));
}

function isElimLabel(label: string | null | undefined, type?: string | null): boolean {
  if (type === "elim" || type === "final") return true;
  const key = roundKey(label);
  return !!key && !key.startsWith("round ");
}

/**
 * Policy videos still match generic debate divisions (Varsity, Open, CX)
 * when the event name does not say "policy". Other formats stay strict.
 */
export function eventFitsBracketStyle(
  event: { name?: string | null; abbr?: string | null; type?: string | null },
  style?: number | null,
): boolean {
  if (eventMatchesStyle(event, style)) return true;
  if (style !== 1) return false;
  if (event.type && !/debate/i.test(event.type)) return false;
  const hay = `${event.abbr ?? ""} ${event.name ?? ""}`.toLowerCase();
  return !/\b(pf|pufo|public[\s-]?forum|ld|lincoln|parli|npdl|parliamentary|speech|congress|interp|extemp)\b/.test(hay);
}

interface PublicFetch {
  status: number;
  location: string | null;
  body: string;
}

async function getPublic(fetcher: FetchLike, url: string, accept: string): Promise<PublicFetch> {
  const res = await fetcher(url, {
    headers: { accept },
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  const location = res.headers.get("location");
  const redirected = res.status >= 300 && res.status < 400;
  const body = redirected ? "" : await res.text();
  return { status: res.status, location, body };
}

function loginWall(got: PublicFetch): boolean {
  const target = `${got.location ?? ""} ${got.body}`.toLowerCase();
  return got.status === 401 || got.status === 403 || target.includes("/user/login") || target.includes("must log in") || target.includes("log in to access");
}

function blockedReason(got: PublicFetch): string {
  if (got.location) return `redirected to ${got.location}`;
  if (loginWall(got)) return "Tabroom asked for a login";
  return "no public bracket on this page";
}

function decode(text: string): string {
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/** Round-result links on a public Tabroom results index. */
export function parseResultsIndex(html: string, tournamentId: number): { roundId: string; label: string; url: string }[] {
  const found: { roundId: string; label: string; url: string }[] = [];
  const seen = new Set<string>();
  const pattern = /<a\b[^>]*href=["']([^"']*round_results\.mhtml\?[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(pattern)) {
    const href = match[1].replace(/&amp;/g, "&");
    const roundId = href.match(/[?&]round_id=(\d+)/)?.[1];
    if (!roundId || seen.has(roundId)) continue;
    const label = decode(match[2]);
    if (!isElimLabel(label)) continue;
    seen.add(roundId);
    const url = href.startsWith("http")
      ? href
      : `${TABROOM_SITE}${href.startsWith("/") ? "" : "/index/tourn/results/"}${href}`;
    found.push({ roundId, label, url: url.includes("tourn_id=") ? url : `${url}${url.includes("?") ? "&" : "?"}tourn_id=${tournamentId}` });
  }
  return found;
}

/** Pairings from one public Tabroom round-results page. */
export function parseRoundResults(html: string): BracketDebate[] {
  const debates: BracketDebate[] = [];
  const rows = html.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? [];
  for (const row of rows) {
    const cells = [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) => decode(cell[1])).filter(Boolean);
    if (cells.length < 2) continue;
    const aff = cells[0];
    const neg = cells[1];
    if (!aff || !neg || /^(aff|neg|pro|con|side)$/i.test(aff)) continue;
    const decisionText = cells.slice(2).join(" ");
    const winnerSide = /\bneg\b|\bcon\b|\bopp\b/i.test(decisionText) && !/\baff\b|\bpro\b/i.test(decisionText)
      ? "neg"
      : /\baff\b|\bpro\b|\bgov\b/i.test(decisionText)
        ? "aff"
        : null;
    debates.push({ aff, neg, decision: winnerSide ? winnerSide.toUpperCase() : null, winnerSide });
  }
  return debates;
}

interface DownloadBallot {
  entry_code?: string | null;
  side?: string | number | null;
  scores?: { tag?: string | null; value?: string | number | null }[];
}

interface DownloadSection {
  ballots?: DownloadBallot[];
}

interface DownloadRound {
  type?: string | null;
  label?: string | null;
  name?: string | number | null;
  sections?: DownloadSection[];
}

interface DownloadEvent {
  abbr?: string | null;
  name?: string | null;
  type?: string | null;
  rounds?: DownloadRound[];
}

interface DownloadTournament {
  name?: string | null;
  categories?: { events?: DownloadEvent[] }[];
}

function sideOf(side: string | number | null | undefined): "aff" | "neg" | null {
  if (side === 1 || side === "1") return "aff";
  if (side === 2 || side === "2") return "neg";
  return null;
}

function debateFromSection(section: DownloadSection): BracketDebate | null {
  const bySide: Record<"aff" | "neg", { code: string; wins: number; ballots: number }> = {
    aff: { code: "", wins: 0, ballots: 0 },
    neg: { code: "", wins: 0, ballots: 0 },
  };
  for (const ballot of section.ballots ?? []) {
    const side = sideOf(ballot.side);
    const code = ballot.entry_code?.trim();
    if (!side || !code) continue;
    bySide[side].code = code;
    const win = (ballot.scores ?? []).find((score) => score.tag === "winloss");
    if (!win) continue;
    bySide[side].ballots += 1;
    if (Number(win.value) === 1) bySide[side].wins += 1;
  }
  if (!bySide.aff.code || !bySide.neg.code) return null;
  let winnerSide: "aff" | "neg" | null = null;
  if (bySide.aff.ballots && bySide.neg.ballots && bySide.aff.wins !== bySide.neg.wins) {
    winnerSide = bySide.aff.wins > bySide.neg.wins ? "aff" : "neg";
  }
  const decision = winnerSide
    ? `${winnerSide.toUpperCase()} ${Math.max(bySide.aff.wins, bySide.neg.wins)}-${Math.min(bySide.aff.wins, bySide.neg.wins)}`
    : null;
  return { aff: bySide.aff.code, neg: bySide.neg.code, decision, winnerSide };
}

/** Elimination rounds from Tabroom's public tournament backup. */
export function bracketFromDownload(data: DownloadTournament, style: number | null | undefined): BracketRound[] {
  const events = (data.categories ?? []).flatMap((category) => category.events ?? []).filter((event) => eventFitsBracketStyle(event, style));
  const many = events.filter((event) => (event.rounds ?? []).some((round) => isElimLabel(round.label, round.type))).length > 1;
  const rounds: BracketRound[] = [];
  for (const event of events) {
    for (const round of event.rounds ?? []) {
      if (!isElimLabel(round.label, round.type)) continue;
      const debates = (round.sections ?? []).map(debateFromSection).filter((debate): debate is BracketDebate => !!debate);
      if (!debates.length) continue;
      const label = round.label?.trim() || `Round ${round.name ?? ""}`.trim();
      rounds.push({ label: many && event.abbr ? `${event.abbr} ${label}` : label, debates });
    }
  }
  return sortRounds(rounds);
}

async function loadHtmlBracket(
  fetcher: FetchLike,
  tournamentId: number,
): Promise<{ rounds: BracketRound[]; blocked: TabroomPublicError | null }> {
  const indexUrl = tabroomResultsIndexUrl(tournamentId);
  const index = await getPublic(fetcher, indexUrl, "text/html");
  if (index.status !== 200 || loginWall(index) || !index.body) {
    return { rounds: [], blocked: new TabroomPublicError(indexUrl, index.status, blockedReason(index)) };
  }
  const links = parseResultsIndex(index.body, tournamentId);
  const rounds: BracketRound[] = [];
  for (const link of links) {
    const page = await getPublic(fetcher, link.url, "text/html");
    if (page.status !== 200 || loginWall(page)) {
      return { rounds: [], blocked: new TabroomPublicError(link.url, page.status, blockedReason(page)) };
    }
    const debates = parseRoundResults(page.body);
    if (debates.length) rounds.push({ label: link.label, debates });
  }
  return { rounds: sortRounds(rounds), blocked: null };
}

/**
 * Public Tabroom elimination bracket. Tries the classic results pages, then
 * the public tournament backup. Throws {@link TabroomPublicError} with the
 * URL and status when neither returns rounds.
 */
export async function loadTabroomPublicBracket(
  tournamentId: number,
  tournamentName: string,
  style: number | null | undefined,
  fetcher: FetchLike = fetch,
): Promise<TournamentBracket> {
  const html = await loadHtmlBracket(fetcher, tournamentId).catch((error: unknown) => ({
    rounds: [] as BracketRound[],
    blocked: new TabroomPublicError(
      tabroomResultsIndexUrl(tournamentId),
      0,
      error instanceof Error ? error.message : "request failed",
    ),
  }));
  if (html.rounds.length) {
    return {
      source: "tabroom",
      tournamentId,
      tournamentName,
      url: tabroomResultsIndexUrl(tournamentId),
      rounds: html.rounds,
    };
  }

  const downloadUrl = tabroomDownloadUrl(tournamentId);
  const download = await getPublic(fetcher, downloadUrl, "application/json");
  if (download.status !== 200 || loginWall(download)) {
    const htmlNote = html.blocked ? `${html.blocked.message}; ` : "";
    throw new TabroomPublicError(downloadUrl, download.status, `${htmlNote}${blockedReason(download)}`);
  }
  let parsed: DownloadTournament;
  try {
    parsed = JSON.parse(download.body) as DownloadTournament;
  } catch {
    throw new TabroomPublicError(downloadUrl, download.status, "response was not tournament JSON");
  }
  const rounds = bracketFromDownload(parsed, style);
  if (!rounds.length) {
    const htmlNote = html.blocked ? `${html.blocked.message}; ` : "";
    throw new TabroomPublicError(downloadUrl, download.status, `${htmlNote}no elimination rounds for this format`);
  }
  return {
    source: "tabroom",
    tournamentId,
    tournamentName: parsed.name?.trim() || tournamentName,
    url: tabroomResultsIndexUrl(tournamentId),
    rounds,
  };
}
