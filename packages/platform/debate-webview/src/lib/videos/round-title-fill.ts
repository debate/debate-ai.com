/**
 * @fileoverview Fills a partial debate round title / pairing from the site's
 * video library first, then Tabroom, then College Debate Results.
 *
 * Starts from whatever the caller already knows (and what `readTitleFields`
 * can parse out of a title), infers a missing format from school names on the
 * rankings lists, then looks the round up in order:
 *
 * 1. site video search (`/api/videos` via an injectable searcher);
 * 2. Tabroom (`lookupTabroomResult`);
 * 3. College Debate Results (`lookupCollegeResult`).
 *
 * Only blank fields are filled — an explicit value on the request is never
 * overwritten. Lookups that throw (network, auth, budget) are recorded and
 * skipped so a single upstream outage still returns what earlier steps found.
 *
 * @module lib/videos/round-title-fill
 */

import {
  createBudgetedFetcher,
  lookupCollegeResult,
  type CollegeResultsLookup,
} from "@debate-ai/videos-admin/src/lib/college-results";
import { lookupTabroomResult } from "@debate-ai/videos-admin/src/lib/tabroom-results";
import { readTitleFields, type AutofillFields } from "./video-title-fields";
import { inferStyleFromSchools, type SchoolFormatInference } from "./school-format";
import { resultsSourceFor } from "./round-decision";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Most upstream requests one fill may make (Tabroom + college share a budget). */
export const ROUND_FILL_MAX_REQUESTS = 45;

/** Partial round the caller already knows. */
export interface RoundFillInput {
  title?: string | null;
  channel?: string | null;
  description?: string | null;
  tournament?: string | null;
  roundLevel?: string | null;
  affTeam?: string | null;
  negTeam?: string | null;
  style?: number | null;
  seasonYear?: number | null;
  publishedAt?: string | null;
}

/** Fields the fill may return. Absent / null means still unknown. */
export interface RoundFillFields {
  title?: string | null;
  channel?: string | null;
  style?: number | null;
  tournament?: string | null;
  roundLevel?: string | null;
  affTeam?: string | null;
  negTeam?: string | null;
  affWin?: boolean | null;
  judgeDecision?: string | null;
  seasonYear?: number | null;
  publishedAt?: string | null;
  speechDocsUrl?: string | null;
  arg1ac?: string | null;
  arg2nr?: string | null;
  /** Matching library video id when the site search found one. */
  videoId?: string | null;
}

/** One site-library round candidate, already projected from a video tuple/row. */
export interface SiteRoundCandidate {
  videoId: string;
  title: string;
  channel?: string | null;
  style: number | null;
  tournament: string | null;
  roundLevel: string | null;
  affTeam: string | null;
  negTeam: string | null;
  affWin: boolean | null;
  judgeDecision: string | null;
  seasonYear: number | null;
  publishedAt: string | null;
  speechDocsUrl?: string | null;
  arg1ac?: string | null;
  arg2nr?: string | null;
}

/** What the site searcher is asked for. */
export interface SiteRoundSearchQuery {
  q: string | null;
  competitors: string[] | null;
  style: number | null;
  limit: number;
}

export type SiteRoundSearch = (query: SiteRoundSearchQuery) => Promise<SiteRoundCandidate[]>;

/** Steps that contributed at least one field. */
export type RoundFillSource = "parse" | "school-format" | "site" | "tabroom" | "college";

export interface RoundFillResult {
  fields: RoundFillFields;
  /** Whether the title/description looked like a recorded round. */
  isRound: boolean;
  /** Rule parse of the title/description (before lookups). */
  parsed: AutofillFields;
  formatInference: SchoolFormatInference;
  site: SiteRoundCandidate | null;
  tabroom: CollegeResultsLookup | null;
  college: CollegeResultsLookup | null;
  sourcesUsed: RoundFillSource[];
  /** Upstream failures that were skipped, keyed by step. */
  errors: Partial<Record<"site" | "tabroom" | "college", string>>;
}

export interface RoundFillDeps {
  searchSite?: SiteRoundSearch;
  fetch?: FetchLike;
  tabroomFetch?: FetchLike;
}

const blank = (value: unknown): boolean =>
  value === undefined || value === null || (typeof value === "string" && !value.trim());

/** Copies `next` onto `fields` only where `fields` is still blank. */
function fillMissing(fields: RoundFillFields, next: Partial<RoundFillFields>): string[] {
  const filled: string[] = [];
  for (const [key, value] of Object.entries(next) as Array<[keyof RoundFillFields, RoundFillFields[keyof RoundFillFields]]>) {
    if (blank(fields[key]) && !blank(value)) {
      fields[key] = value as never;
      filled.push(key);
    }
  }
  return filled;
}

function normalizeTeam(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .replace(/#\s*\d+/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function teamsMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = normalizeTeam(a);
  const right = normalizeTeam(b);
  if (!left || !right) return false;
  if (left === right) return true;
  // Same school + code letters in either order ("Kansas LS" ≈ "Kansas SL").
  const leftParts = left.split(" ");
  const rightParts = right.split(" ");
  if (leftParts.length < 2 || rightParts.length < 2) {
    return left.includes(right) || right.includes(left);
  }
  const leftCode = leftParts[leftParts.length - 1]!;
  const rightCode = rightParts[rightParts.length - 1]!;
  const leftSchool = leftParts.slice(0, -1).join(" ");
  const rightSchool = rightParts.slice(0, -1).join(" ");
  const sameLetters = [...leftCode].sort().join("") === [...rightCode].sort().join("");
  return sameLetters && (leftSchool === rightSchool || leftSchool.includes(rightSchool) || rightSchool.includes(leftSchool));
}

function textOverlap(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = normalizeTeam(a);
  const right = normalizeTeam(b);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

/** How well a library candidate matches what we already know. */
export function scoreSiteCandidate(known: RoundFillFields, candidate: SiteRoundCandidate): number {
  let score = 0;
  const affOk = teamsMatch(known.affTeam, candidate.affTeam) || teamsMatch(known.affTeam, candidate.negTeam);
  const negOk = teamsMatch(known.negTeam, candidate.negTeam) || teamsMatch(known.negTeam, candidate.affTeam);
  if (affOk && negOk) score += 10;
  else if (affOk || negOk) score += 3;
  if (textOverlap(known.tournament, candidate.tournament)) score += 5;
  if (textOverlap(known.roundLevel, candidate.roundLevel)) score += 3;
  if (known.style != null && candidate.style != null && known.style === candidate.style) score += 2;
  if (known.title && textOverlap(known.title, candidate.title)) score += 2;
  return score;
}

function pickSiteMatch(known: RoundFillFields, candidates: SiteRoundCandidate[]): SiteRoundCandidate | null {
  let best: SiteRoundCandidate | null = null;
  let bestScore = 0;
  for (const candidate of candidates) {
    // Lectures (non-numeric style) never fill a round.
    if (candidate.style == null || !Number.isFinite(candidate.style)) continue;
    const score = scoreSiteCandidate(known, candidate);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  // Need a real pairing or tournament hit — a weak title-only match is noise.
  return bestScore >= 5 ? best : null;
}

function lookupFromMatch(lookup: CollegeResultsLookup): Partial<RoundFillFields> {
  if (!lookup.match) {
    return {
      tournament: lookup.tournament?.name ?? null,
      roundLevel: lookup.round,
    };
  }
  const affWin =
    lookup.status === "verified" && lookup.winnerSide
      ? (lookup.winnerSide === "aff") !== lookup.sidesSwapped
      : null;
  return {
    tournament: lookup.tournament?.name ?? null,
    roundLevel: lookup.round,
    affTeam: lookup.sidesSwapped ? lookup.match.negTeam : lookup.match.affTeam,
    negTeam: lookup.sidesSwapped ? lookup.match.affTeam : lookup.match.negTeam,
    affWin,
    judgeDecision: lookup.ballots ?? lookup.match.decision,
  };
}

function needsLookup(fields: RoundFillFields): boolean {
  return (
    blank(fields.style) ||
    blank(fields.tournament) ||
    blank(fields.roundLevel) ||
    blank(fields.affTeam) ||
    blank(fields.negTeam) ||
    blank(fields.affWin) ||
    blank(fields.judgeDecision)
  );
}

function lookable(fields: RoundFillFields): fields is RoundFillFields & { tournament: string; affTeam: string; negTeam: string } {
  return !!fields.tournament?.trim() && !!fields.affTeam?.trim() && !!fields.negTeam?.trim();
}

function buildSiteQuery(fields: RoundFillFields, input: RoundFillInput): SiteRoundSearchQuery {
  const title = input.title?.trim() || null;
  const parts = [fields.tournament, fields.roundLevel, fields.affTeam, fields.negTeam].filter(
    (part): part is string => !!part?.trim(),
  );
  const q = title || (parts.length ? parts.join(" ") : null);
  const competitors = [fields.affTeam, fields.negTeam].filter((t): t is string => !!t?.trim());
  return {
    q,
    competitors: competitors.length ? competitors : null,
    style: fields.style ?? null,
    limit: 25,
  };
}

/**
 * Fills a partial round from parse → school format → site → Tabroom → college.
 */
export async function fillRoundTitle(input: RoundFillInput, deps: RoundFillDeps = {}): Promise<RoundFillResult> {
  const title = input.title?.trim() ?? "";
  const description = input.description ?? "";
  const channel = input.channel ?? undefined;

  const parsedResult = readTitleFields({ title, channel, description });
  const parsed = parsedResult.fields;

  const fields: RoundFillFields = {};
  const sourcesUsed: RoundFillSource[] = [];
  const errors: RoundFillResult["errors"] = {};

  // Explicit request fields first — never overwritten later.
  fillMissing(fields, {
    title: input.title,
    channel: input.channel,
    tournament: input.tournament,
    roundLevel: input.roundLevel,
    affTeam: input.affTeam,
    negTeam: input.negTeam,
    style: input.style,
    seasonYear: input.seasonYear,
    publishedAt: input.publishedAt,
  });

  if (fillMissing(fields, {
    style: parsed.style,
    tournament: parsed.tournament,
    roundLevel: parsed.roundLevel,
    affTeam: parsed.affTeam,
    negTeam: parsed.negTeam,
    affWin: parsed.affWin,
    judgeDecision: parsed.judgeDecision,
    speechDocsUrl: parsed.speechDocsUrl,
    arg1ac: parsed.arg1ac,
    arg2nr: parsed.arg2nr,
  }).length) {
    sourcesUsed.push("parse");
  }

  const formatInference = inferStyleFromSchools(fields.affTeam, fields.negTeam);
  if (blank(fields.style) && formatInference.style != null) {
    fields.style = formatInference.style;
    sourcesUsed.push("school-format");
  }

  let site: SiteRoundCandidate | null = null;
  if (deps.searchSite && (buildSiteQuery(fields, input).q || buildSiteQuery(fields, input).competitors)) {
    try {
      const query = buildSiteQuery(fields, input);
      const candidates = await deps.searchSite(query);
      site = pickSiteMatch(fields, candidates);
      if (site && fillMissing(fields, {
        videoId: site.videoId,
        title: site.title,
        channel: site.channel,
        style: site.style,
        tournament: site.tournament,
        roundLevel: site.roundLevel,
        affTeam: site.affTeam,
        negTeam: site.negTeam,
        affWin: site.affWin,
        judgeDecision: site.judgeDecision,
        seasonYear: site.seasonYear,
        publishedAt: site.publishedAt,
        speechDocsUrl: site.speechDocsUrl,
        arg1ac: site.arg1ac,
        arg2nr: site.arg2nr,
      }).length) {
        sourcesUsed.push("site");
      }
    } catch (error) {
      errors.site = error instanceof Error ? error.message : String(error);
    }
  }

  let tabroom: CollegeResultsLookup | null = null;
  let college: CollegeResultsLookup | null = null;

  const budgeted = (fetcher: FetchLike) =>
    createBudgetedFetcher(fetcher, { maxRequests: ROUND_FILL_MAX_REQUESTS });

  const source = resultsSourceFor(fields.style ?? null);
  const tryTabroom = lookable(fields) && needsLookup(fields) && source !== "college-debate-results";
  const tryCollege = lookable(fields) && needsLookup(fields) && source !== "tabroom";

  if (tryTabroom && deps.tabroomFetch) {
    try {
      tabroom = await lookupTabroomResult(
        {
          tournament: fields.tournament!,
          roundLevel: fields.roundLevel,
          affTeam: fields.affTeam!,
          negTeam: fields.negTeam!,
          seasonYear: fields.seasonYear,
          publishedAt: fields.publishedAt,
          style: fields.style,
        },
        budgeted(deps.tabroomFetch),
      );
      if ((tabroom.match || tabroom.tournament) && fillMissing(fields, lookupFromMatch(tabroom)).length) {
        sourcesUsed.push("tabroom");
      }
    } catch (error) {
      errors.tabroom = error instanceof Error ? error.message : String(error);
    }
  }

  if (tryCollege && needsLookup(fields)) {
    try {
      college = await lookupCollegeResult(
        {
          tournament: fields.tournament!,
          roundLevel: fields.roundLevel,
          affTeam: fields.affTeam!,
          negTeam: fields.negTeam!,
          seasonYear: fields.seasonYear,
          publishedAt: fields.publishedAt,
        },
        budgeted(deps.fetch ?? fetch),
      );
      if (college.match || college.tournament) {
        const fromCollege: Partial<RoundFillFields> = lookupFromMatch(college);
        if (college.match && blank(fields.style)) fromCollege.style = 4;
        if (fillMissing(fields, fromCollege).length) {
          sourcesUsed.push("college");
        }
      }
    } catch (error) {
      errors.college = error instanceof Error ? error.message : String(error);
    }
  }

  return {
    fields,
    isRound: parsedResult.isRound || !!(fields.affTeam && fields.negTeam && (fields.tournament || fields.roundLevel)),
    parsed,
    formatInference,
    site,
    tabroom,
    college,
    sourcesUsed,
    errors,
  };
}
