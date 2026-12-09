/**
 * @fileoverview App wiring for the public round-title fill API: maps the
 * video library search onto the injectable site searcher in
 * `@debate-ai/webview/lib/videos/round-title-fill`.
 *
 * @module lib/videos/round-title-fill
 */

import { tupleToVideoRow, type VideoTuple } from "@debate-ai/videos/src/data/video-rows";
import {
  fillRoundTitle,
  type RoundFillDeps,
  type RoundFillInput,
  type RoundFillResult,
  type SiteRoundCandidate,
  type SiteRoundSearch,
} from "@debate-ai/webview/lib/videos/round-title-fill";
import { getVideoPage } from "./video-repository";

export type {
  RoundFillFields,
  RoundFillInput,
  RoundFillResult,
  RoundFillSource,
  SiteRoundCandidate,
} from "@debate-ai/webview/lib/videos/round-title-fill";

export { fillRoundTitle, scoreSiteCandidate } from "@debate-ai/webview/lib/videos/round-title-fill";
export { inferStyleFromSchools, schoolFromTeamLabel } from "@debate-ai/webview/lib/videos/school-format";

/** Projects a library video tuple into the fill searcher's candidate shape. */
export function siteCandidateFromTuple(tuple: VideoTuple): SiteRoundCandidate | null {
  const row = tupleToVideoRow(tuple, "round");
  if (!row || row.style == null) return null;
  return {
    videoId: row.videoId,
    title: row.title,
    channel: row.channel,
    style: row.style,
    tournament: row.tournament,
    roundLevel: row.roundLevel,
    affTeam: row.affTeam,
    negTeam: row.negTeam,
    affWin: row.affWin,
    judgeDecision: row.judgeDecision,
    seasonYear: row.seasonYear || null,
    publishedAt: row.publishedAt || null,
    speechDocsUrl: row.speechDocsUrl,
    arg1ac: row.arg1ac,
    arg2nr: row.arg2nr,
  };
}

/** Site searcher backed by the paginated `/api/videos` SQL feed. */
export function createSiteRoundSearch(): SiteRoundSearch {
  return async ({ q, competitors, style, limit }) => {
    const page = await getVideoPage({
      source: "round",
      q,
      competitors,
      style,
      limit: limit ?? 25,
      offset: 0,
      sort: "Views",
    });
    return page.videos
      .map((tuple) => siteCandidateFromTuple(tuple as VideoTuple))
      .filter((row): row is SiteRoundCandidate => row !== null);
  };
}

/** Fills a partial round using the site's video library plus live lookups. */
export async function fillRoundTitleForRequest(
  input: RoundFillInput,
  deps: Omit<RoundFillDeps, "searchSite"> & { searchSite?: SiteRoundSearch } = {},
): Promise<RoundFillResult> {
  return fillRoundTitle(input, {
    ...deps,
    searchSite: deps.searchSite ?? createSiteRoundSearch(),
  });
}
