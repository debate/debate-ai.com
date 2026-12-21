/**
 * @fileoverview Compact video library used when the full `data/videos/*.json`
 * assets are not in the Worker bundle.
 *
 * Production serves `/api/videos` from D1. Local `wrangler dev --local` smoke
 * (and any other unseeded SQL path) falls back to JSON; without these rows that
 * path returns `total=0` and the deploy smoke gate's "Database / data path"
 * check fails. Keep this set small — it is a stand-in, not the real library.
 * @module lib/videos/video-json-fixture
 */

import { buildVideoRows, type VideoRow, type VideoTuple } from "@debate-ai/videos/src/data/video-rows";

/** Rounds copied from the former college / mixed library assets (trimmed). */
const ROUNDS = [
  [
    "uQ1-3BOv_6E",
    "NDT 2026 - Octas - AFF Kansas LS v NEG Michigan SS",
    "2026-04-02",
    "Kansas Debate",
    1840,
    "",
    4,
    "NDT 2026",
    "Octas",
    "Kansas LS",
    "Michigan SS",
    null,
    null,
    null,
    null,
    false,
    null,
  ],
  [
    "qx7Xx_6exzk",
    "NDT 2022 - Finals - Dartmouth SV (Aff) vs Michigan PR (Neg)",
    "2022-04-05",
    "Jacob Wilkus",
    23533,
    "NDT 2022 - Finals",
    4,
    "NDT 2022",
    "Finals",
    "Dartmouth SV",
    "Michigan PR",
    null,
    null,
    null,
    null,
    true,
  ],
  [
    "toc2024pfF1",
    "TOC 2024 PF Finals - Strake Jesuit AB vs Lake Highland CD",
    "2024-04-28",
    "NSDA",
    980,
    "100% of the vote",
    2,
    "TOC 2024",
    "Finals",
    "Strake Jesuit AB",
    "Lake Highland CD",
    null,
    null,
    null,
    null,
    false,
  ],
  [
    "ldGlenbrook",
    "Glenbrooks 2023 LD Semis - Harvard-Westlake JS vs Greenhill KM",
    "2023-11-20",
    "LD Channel",
    455,
    "semis",
    3,
    "Glenbrooks 2023",
    "Semis",
    "Harvard-Westlake JS",
    "Greenhill KM",
    null,
    null,
    null,
    null,
    false,
  ],
] as unknown as VideoTuple[];

/** Lectures copied from the former `debate-lectures.json` asset (trimmed). */
const LECTURES = [
  [
    "Afl7_hl-H0c",
    "2022 NDT Finals - Round Analysis Infographic",
    "2026-08-03",
    "d3v",
    1,
    "Full Round: https://www.youtube.com/watch?v=qx7Xx_6exzk",
    "Round Analysis",
  ],
  ["lecKritik01", "Kritik basics explained", "2024-09-01", "Coach", 7000, "kritik lecture", "Kritiks"],
  ["demoPf00001", "PF demo: a full round", "2025-03-03", "Coach", 400, "", "Demo Debates"],
  [
    "B0xEo-aIFHg",
    "Practice Speech 2AR | 2016 Tournament of Champions LD Round 4",
    "2016-08-26",
    "DebateDrills",
    608,
    "Parker Whitfill practices the 2ar, redo'ing a possible 2AR from 2016 TOC.",
    "Judge & Tournament Skills",
  ],
] as unknown as VideoTuple[];

/** Built once — the JSON fallback is read-only for the Worker lifetime. */
const FIXTURE_ROWS: VideoRow[] = buildVideoRows({
  rounds: [{ data: ROUNDS }],
  lectures: { data: LECTURES },
  topPicks: { data: ["lecKritik01", "qx7Xx_6exzk"] },
});

/**
 * Whether {@link getVideoJsonFixtureRows} is the active JSON source.
 *
 * Admin / CLI seed must not treat this compact set as the full library: the
 * seed's trailing prune would delete every production video that is not in
 * the fixture list.
 */
export const VIDEO_JSON_IS_FIXTURE_FALLBACK = true;

/** Rows the JSON `/api/videos` fallback serves when D1 is empty or unavailable. */
export function getVideoJsonFixtureRows(): VideoRow[] {
  return FIXTURE_ROWS;
}
