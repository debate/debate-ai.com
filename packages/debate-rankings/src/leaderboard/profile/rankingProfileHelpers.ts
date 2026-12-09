/**
 * @fileoverview Pure helpers behind the `@<handle>` profile pages
 * (teams and schools share the address space): the URL slugs a
 * rankings row links to, the lookups that turn a slug back into
 * rows across every `debate-rankings-sync-data` dataset, the stats a school
 * profile aggregates, and the video-search query each profile
 * runs. Team pages moved from `/teams/<slug>` to `@<handle>`
 * (school plus last names; initials before that) and school pages from `/schools/<slug>`
 * to `@<school>`; the old shapes redirect, and a team slug of
 * either shape still resolves, so links written before the move
 * keep working.
 * @module leaderboard/profile/rankingProfileHelpers
 */

import {
  entryInitials,
  entryLastNames,
  findTeamRanking,
  findTeamRoster,
  schoolLevel,
  schoolMatchScore,
  schoolSearchNames,
  teamSearchNames,
  type RankingDataset,
  type RankingDatasetId,
  type RankingEntry,
} from "../../index";
import type { VideoDebateStyle as DebateStyle } from "../../topics/debate-topics";
import { COLLEGE_HANDLE_ALIASES, COLLEGE_SCHOOL_NAMES } from "../../schools/school-alias-data";
import { HS_SCHOOL_HANDLE_ALIASES } from "../../schools/hs-school-aliases";

/**
 * Lowercase, dash-separated URL segment for a school or team name. Accents are
 * folded to ASCII and every run of other characters becomes one `-`.
 *
 * @param text - School name, or school plus team name.
 */
export function profileSlug(text: string): string {
  return (text ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Handle identifying one team (or LD debater) for its `@handle` URL:
 * its school plus its debaters' last names, e.g. `strath-haven-yang-smith`
 * for a pair or `harker-daswani` for an LD debater. Two partnerships at one
 * school with the same last names share a handle; the profile then shows
 * every row that shares it, the same way it shows a team ranked in several
 * divisions. A team in the hand-kept rosters (`findTeamRoster`) uses its
 * roster's surnames whole, so Iowa AP is `iowa-anderson-mcelligott-parfenoff`.
 */
export function teamHandle(entry: Pick<RankingEntry, "school" | "name">): string {
  return teamHandleFor(teamHandleSchool(entry.school), entry);
}

/**
 * The school part of a team handle: the school's hand-picked short handle
 * (`SCHOOL_HANDLE_OVERRIDES`) when it has one, so St. Mark's School of Texas
 * teams live at `st-marks-gulakov-miles` rather than
 * `st-mark-s-school-of-texas-tx-gulakov-miles`; otherwise the plain slug of
 * the school name as the rankings spell it.
 */
export function teamHandleSchool(school: string): string {
  const slug = profileSlug(school);
  return SCHOOL_HANDLE_OVERRIDES[slug] ?? slug;
}

/** `school` plus the team's debaters' last names: the roster's when it has one, else each name's last word. */
function teamHandleFor(school: string, entry: Pick<RankingEntry, "school" | "name">): string {
  const roster = findTeamRoster({ school: entry.school, name: entry.name });
  const names = roster ? roster.lastNames : entryLastNames(entry.name);
  return profileSlug(`${school} ${names.join(" ")}`);
}

/**
 * The handle a team had before a school's short handle was used for it
 * (`st-mark-s-school-of-texas-tx-gulakov-miles`). Still resolves, and the page
 * swaps it for {@link teamHandle} in the address bar.
 */
function legacyTeamHandle(entry: Pick<RankingEntry, "school" | "name">): string {
  return teamHandleFor(profileSlug(entry.school), entry);
}

/** School plus each debater's last word (`iowa-mcelligott-parfenoff`): the rule before rosters. */
function lastWordHandle(entry: Pick<RankingEntry, "school" | "name">): string {
  return profileSlug(`${entry.school} ${entryLastNames(entry.name).join(" ")}`);
}

/**
 * The older school-plus-initials handle (`strath-haven-ys`) team pages used
 * before last names. Still resolves, and the page swaps it for
 * {@link teamHandle} in the address bar.
 */
export function teamInitialsHandle(entry: Pick<RankingEntry, "school" | "name">): string {
  return profileSlug(`${entry.school} ${entryInitials(entry.name)}`);
}

/** Slug identifying one team (or LD debater): its school plus its name. */
export function teamSlug(entry: Pick<RankingEntry, "school" | "name">): string {
  return profileSlug(`${entry.school} ${entry.name}`);
}

/** Path of the team profile page for a rankings row: its `@handle`. */
export function teamHref(entry: Pick<RankingEntry, "school" | "name">): string {
  return `/@${teamHandle(entry)}`;
}

/**
 * A school name with its "University" wording dropped, when it has any: a
 * trailing "University" (`Emory University` → `Emory`) or a leading
 * "(The) University of" (`University of Kansas` → `Kansas`). When either is
 * dropped, a trailing state tag goes too (`Yale University (CT)` → `Yale`),
 * since a university's name is unique without it. Other names come back
 * unchanged, so high schools keep their tags and `University School (OH)`
 * stays whole.
 */
export function withoutUniversity(school: string): string {
  const name = (school ?? "").trim();
  const tagless = name.replace(/\s*\([^)]*\)\s*$/, "");
  const stripped = tagless
    .replace(/^(?:the\s+)?university\s+of\s+(?:the\s+)?/i, "")
    .replace(/[\s,-]+university$/i, "")
    .trim();
  return stripped && stripped !== tagless ? stripped : name;
}

/**
 * The `@school` handle for a school name: its {@link profileSlug} without
 * "University" (`Emory University` → `emory`, `University of Kansas` →
 * `kansas`), so the full names college data and claims use land on the same
 * page as the rankings' short names. Every school link and stored school key
 * goes through this.
 */
export function schoolHandle(school: string): string {
  const slug = rawSchoolHandle(school);
  return COLLEGE_HANDLE_ALIASES[slug] ?? slug;
}

/**
 * The handle a name gets on its own, before college aliases: what
 * {@link schoolHandle} used to return. Two spellings of one college can get
 * two of these (`state-university-of-new-york-binghamton`, `binghamton`);
 * `COLLEGE_HANDLE_ALIASES` (`schools/school-alias-data.ts`) folds them into one.
 */
export function rawSchoolHandle(school: string): string {
  const stripped = withoutUniversity(school);
  const slug = profileSlug(stripped);
  // A university never joins the high school of the same short name
  // ("Bellarmine University" is not Bellarmine College Preparatory).
  if (HS_SCHOOL_HANDLE_ALIASES[slug] && stripped !== (school ?? "").trim()) return profileSlug(school);
  return SCHOOL_HANDLE_OVERRIDES[slug] ?? slug;
}

/** Every name the college at `handle` goes by in the college tables, or `[]`. */
export function schoolAliases(handle: string): readonly string[] {
  return COLLEGE_SCHOOL_NAMES[canonicalSchoolHandle(handle)] ?? [];
}

/**
 * Hand-picked short handles for schools whose generated slug reads badly,
 * keyed by that generated slug (`St. Mark's School of Texas` would be
 * `st-mark-s-school-of-texas`; it lives at `@st-marks`). The old slug still
 * resolves, through {@link canonicalSchoolHandle}, and redirects.
 */
export const SCHOOL_HANDLE_OVERRIDES: Readonly<Record<string, string>> = {
  "st-mark-s-school-of-texas": "st-marks",
  "st-mark-s-school-of-texas-tx": "st-marks",
  "st-marks-school-of-texas": "st-marks",
  "st-mark-s-tx": "st-marks",
  "st-marks-tx": "st-marks",
  ...HS_SCHOOL_HANDLE_ALIASES,
};

/**
 * The {@link schoolHandle} an `@` segment means: an older link built from the
 * full name (`emory-university`, `university-of-kansas`,
 * `yale-university-ct`) maps to the handle the page now lives at; a current
 * handle comes back unchanged.
 */
export function canonicalSchoolHandle(slug: string): string {
  const target = profileSlug(decodeSlug(slug));
  const alias = (handle: string) => COLLEGE_HANDLE_ALIASES[handle] ?? handle;
  if (COLLEGE_HANDLE_ALIASES[target]) return COLLEGE_HANDLE_ALIASES[target];
  if (SCHOOL_HANDLE_OVERRIDES[target]) return alias(SCHOOL_HANDLE_OVERRIDES[target]);
  const stripped = target
    .replace(/^(?:the-)?university-of-(?:the-)?/, "")
    .replace(/-university(?:-[a-z]{2})?$/, "");
  if (stripped !== target && HS_SCHOOL_HANDLE_ALIASES[stripped]) return alias(target);
  return alias(SCHOOL_HANDLE_OVERRIDES[stripped] ?? (stripped || target));
}

/** Path of the school profile page for a school name: its `@school` handle. */
export function schoolHref(school: string): string {
  return `/@${schoolHandle(school)}`;
}

/** One rankings row together with the dataset it was ranked in. */
export interface ProfileEntry {
  datasetId: RankingDatasetId;
  /** Dataset label, e.g. "HS Public Forum". */
  datasetLabel: string;
  /** Number of entries ranked in that dataset. */
  fieldSize: number;
  /** Most rated matches any entry in that dataset played. */
  maxMatches: number;
  entry: RankingEntry;
}

/** Rows of `datasets` matching `predicate`, tagged with their dataset. */
function collect(
  datasets: RankingDataset[],
  predicate: (entry: RankingEntry) => boolean,
): ProfileEntry[] {
  const out: ProfileEntry[] = [];
  for (const dataset of datasets) {
    let maxMatches: number | null = null;
    for (const entry of dataset.entries) {
      if (predicate(entry)) {
        maxMatches ??= dataset.entries.reduce((max, e) => Math.max(max, e.matches), 0);
        out.push({
          datasetId: dataset.id,
          datasetLabel: dataset.label,
          fieldSize: dataset.entries.length,
          maxMatches,
          entry,
        });
      }
    }
  }
  return out;
}

/**
 * Every row whose {@link teamHandle} — or, for older links, whose
 * full-school-name handle, initials handle ({@link teamInitialsHandle}) or school-plus-name
 * {@link teamSlug} — is `slug`.
 * Usually one; more when the same school and name are ranked
 * in several divisions, or two teams share a handle.
 */
export function findTeamEntries(datasets: RankingDataset[], slug: string): ProfileEntry[] {
  const target = profileSlug(decodeSlug(slug));
  if (!target) return [];
  return collect(
    datasets,
    (entry) =>
      teamHandle(entry) === target ||
      legacyTeamHandle(entry) === target ||
      lastWordHandle(entry) === target ||
      teamSlug(entry) === target ||
      teamInitialsHandle(entry) === target,
  );
}

/**
 * Every row whose school's {@link schoolHandle} is `slug`, across all
 * datasets, best rank first. An older full-name link (`emory-university`)
 * still finds the school's rows, through {@link canonicalSchoolHandle}.
 */
export function findSchoolEntries(datasets: RankingDataset[], slug: string): ProfileEntry[] {
  const target = profileSlug(decodeSlug(slug));
  if (!target) return [];
  const canonical = canonicalSchoolHandle(target);
  return collect(datasets, (entry) => {
    const handle = schoolHandle(entry.school);
    return handle === target || handle === canonical || profileSlug(entry.school) === target;
  }).sort(
    (a, b) => a.datasetId.localeCompare(b.datasetId) || a.entry.rank - b.entry.rank,
  );
}

/**
 * Which profile an `@handle` names. A ranked school wins over a team: a
 * school's handle is its bare name while a team's always adds last names, so
 * the two only collide when a team's handle reduces to its school's name, and
 * the school page lists that team anyway. A handle matching neither is
 * `"school"` too, so a school a coach created when claiming it (no ranked
 * entries yet) still gets its page.
 */
export function profileHandleKind(datasets: RankingDataset[], slug: string): "team" | "school" {
  if (findSchoolEntries(datasets, slug).length > 0) return "school";
  return findTeamEntries(datasets, slug).length > 0 ? "team" : "school";
}

/**
 * The team's school in the team's division: every row of that school in the
 * same dataset, the team itself included, for the school-average overlay on a
 * team's radar. Pass the result to {@link schoolDivisionRadarData}.
 *
 * @param item - One of the team's rows, from {@link findTeamEntries}.
 */
export function findSchoolDivisionEntries(datasets: RankingDataset[], item: ProfileEntry): ProfileEntry[] {
  return findSchoolEntries(datasets, schoolHandle(item.entry.school)).filter(
    (other) => other.datasetId === item.datasetId,
  );
}

/** A route param may arrive still percent-encoded; a malformed one is used as-is. */
function decodeSlug(slug: string): string {
  try {
    return decodeURIComponent(slug ?? "");
  } catch {
    return slug ?? "";
  }
}

/** Per-division line of a school profile. */
export interface SchoolDivisionSummary {
  datasetId: RankingDatasetId;
  datasetLabel: string;
  fieldSize: number;
  teams: number;
  bestRank: number;
}

/** Aggregate stats shown at the top of a school profile. */
export interface SchoolSummary {
  /** School name as the rankings spell it. */
  school: string;
  teams: number;
  totalMatches: number;
  bestRank: number | null;
  /** Mean adjusted rating across the school's entries. */
  averageAdjustedRating: number | null;
  divisions: SchoolDivisionSummary[];
}

/**
 * Aggregates a school's ranked entries.
 *
 * @param entries - Output of {@link findSchoolEntries}.
 */
export function summarizeSchool(entries: ProfileEntry[]): SchoolSummary {
  const divisions = new Map<RankingDatasetId, SchoolDivisionSummary>();
  let totalMatches = 0;
  let ratingSum = 0;
  let bestRank: number | null = null;

  for (const { datasetId, datasetLabel, fieldSize, entry } of entries) {
    totalMatches += entry.matches;
    ratingSum += entry.adjustedRating;
    if (bestRank === null || entry.rank < bestRank) bestRank = entry.rank;
    const division = divisions.get(datasetId);
    if (division) {
      division.teams += 1;
      division.bestRank = Math.min(division.bestRank, entry.rank);
    } else {
      divisions.set(datasetId, { datasetId, datasetLabel, fieldSize, teams: 1, bestRank: entry.rank });
    }
  }

  return {
    school: entries[0]?.entry.school ?? "",
    teams: entries.length,
    totalMatches,
    bestRank,
    averageAdjustedRating: entries.length ? ratingSum / entries.length : null,
    divisions: [...divisions.values()],
  };
}

/** Video library style (1 Policy, 2 PF, 3 LD, 4 College) each rankings dataset covers. */
export const DATASET_VIDEO_STYLE: Record<string, DebateStyle> = {
  hscx: 1,
  hspf: 2,
  hsld: 3,
  hsld_sepoct: 3,
  cpd: 4,
};

/**
 * Full-season dataset each video style is ranked in — the reverse of
 * {@link DATASET_VIDEO_STYLE}, leaving out the Sep–Oct LD slice so a team is
 * matched against the whole season.
 */
const VIDEO_STYLE_DATASET: Record<number, RankingDatasetId> = {
  1: "hscx",
  2: "hspf",
  3: "hsld",
  4: "cpd",
};

/** The full-season dataset a round of `style` is ranked in, or `null` for a lecture. */
export function videoStyleDatasetId(style: unknown): RankingDatasetId | null {
  return typeof style === "number" ? (VIDEO_STYLE_DATASET[style] ?? null) : null;
}

/**
 * The rankings row behind a round video's aff or neg team label, looked up in
 * the dataset for the round's style. `null` when the style has no dataset,
 * that dataset is not among `datasets`, or no entry matches the label (see
 * `findTeamRanking` for how loosely the school and initials match).
 *
 * @param datasets - Loaded datasets, e.g. from `useAllRankingDatasets`.
 * @param style - The video's style (`video[6]`).
 * @param label - The video's aff or neg team, e.g. `"Harker LL"`.
 */
export function findVideoTeamRanking(
  datasets: readonly RankingDataset[],
  style: unknown,
  label: string | null | undefined,
): RankingEntry | null {
  const id = videoStyleDatasetId(style);
  if (!id || !label?.trim()) return null;
  const dataset = datasets.find((d) => d.id === id);
  return dataset ? findTeamRanking(dataset.entries, label) : null;
}

/**
 * {@link findVideoTeamRanking}, tagged with its dataset like a profile row, so
 * the watch page can draw the team's {@link teamRadarData} radar. `null` when
 * no entry matches.
 *
 * @param datasets - Loaded datasets, e.g. from `useAllRankingDatasets`.
 * @param style - The video's style (`video[6]`).
 * @param label - The video's aff or neg team, e.g. `"Harker LL"`.
 */
export function findVideoTeamProfile(
  datasets: readonly RankingDataset[],
  style: unknown,
  label: string | null | undefined,
): ProfileEntry | null {
  const id = videoStyleDatasetId(style);
  const dataset = id ? datasets.find((d) => d.id === id) : undefined;
  const entry = dataset && label?.trim() ? findTeamRanking(dataset.entries, label) : null;
  if (!dataset || !entry) return null;
  return {
    datasetId: dataset.id,
    datasetLabel: dataset.label,
    fieldSize: dataset.entries.length,
    maxMatches: dataset.entries.reduce((max, e) => Math.max(max, e.matches), 0),
    entry,
  };
}

/** What a profile's Videos section searches for. */
export interface ProfileVideoSearch {
  /** Phrases matched against a round's aff/neg team, or its title when it has none. */
  competitors: string[];
  /** Only rounds in the divisions the team or school is ranked in. */
  styles: DebateStyle[];
  /** Shown as "N matching …". */
  label: string;
}

/** Video styles of the divisions `entries` are ranked in, in ascending order. */
function profileStyles(entries: Pick<ProfileEntry, "datasetId">[]): DebateStyle[] {
  const styles = new Set<DebateStyle>();
  for (const { datasetId } of entries) {
    const style = DATASET_VIDEO_STYLE[datasetId];
    if (style) styles.add(style);
  }
  return [...styles].sort((a, b) => a - b);
}

/**
 * Video search for a team: rounds whose aff or neg team is the team's school
 * plus its initials (`"Strake Jesuit FS"`), in the divisions it is ranked in.
 *
 * @param entries - Output of {@link findTeamEntries}; the first row names the team.
 */
export function teamVideoSearch(
  entries: (Pick<ProfileEntry, "datasetId"> & { entry: Pick<RankingEntry, "school" | "name"> })[],
): ProfileVideoSearch {
  const entry = entries[0]?.entry;
  if (!entry) return { competitors: [], styles: [], label: "" };
  return {
    competitors: teamSearchNames(entry),
    styles: profileStyles(entries),
    label: `${entry.school} ${entryInitials(entry.name)}`.trim(),
  };
}

/**
 * Video search for a school: rounds whose aff or neg team is from the school,
 * in the divisions it has ranked entries in.
 *
 * @param school - School as the rankings spell it.
 * @param entries - Output of {@link findSchoolEntries}.
 */
export function schoolVideoSearch(school: string, entries: ProfileEntry[]): ProfileVideoSearch {
  return { competitors: schoolSearchNames(school), styles: profileStyles(entries), label: school };
}

/** One spoke of a team's radar chart. */
export interface TeamRadarPoint {
  /** Axis label. */
  metric: string;
  /** Position on the spoke, 0 (center) to 100 (edge); higher is better. */
  score: number;
  /** The real value, as shown in the tooltip. */
  display: string;
}

/**
 * Integer (or em dash) to print under a radar axis label, taken from
 * {@link TeamRadarPoint.display}: rank `#3 of 11` → `3`, `80%` → `80`,
 * `30 of 40 max` → `30`, a plain number such as a rating or match count →
 * rounded, and `no rounds` / `—` → `—`.
 */
export function radarAxisInteger(display: string): string {
  if (display === "no rounds" || display === "—") return "—";
  const rank = /^#(\d+)\b/.exec(display);
  if (rank) return rank[1]!;
  const percent = /^(-?[\d.]+)%$/.exec(display);
  if (percent) return String(Math.round(Number(percent[1])));
  const ofMax = /^(\d+)\s+of\s/.exec(display);
  if (ofMax) return ofMax[1]!;
  const plain = Number(display);
  if (Number.isFinite(plain)) return String(Math.round(plain));
  return "—";
}

const radarPercent = (n: number | null) =>
  n === null ? "no rounds" : `${Math.round(n)}%`;

/**
 * Rank Nationally "Top X%" label: one decimal when ≤ 1% (floored at 0.1% so
 * elite ranks never print `Top 0%`), whole number when above 1%.
 */
export function formatNationalTopPercent(n: number): string {
  const shown = Math.max(n, 0.1);
  return shown <= 1 ? `${shown.toFixed(1)}%` : `${Math.round(shown)}%`;
}

/**
 * The six spokes of a team's radar chart, each scaled to 0–100 so they share
 * one axis: the four win rates as-is (a side with no rounds sits at 0), rank as
 * a field percentile (1st is 100, last is 0), and matches relative to the
 * busiest entry in the same division.
 *
 * Spokes run clockwise from the top: Ranking on top, the neg spokes on the
 * right, Matches at the bottom and the aff spokes on the left, so each side's
 * record reads on its own half of the chart. On each half the elim spoke sits
 * nearer the top (Elim neg just right of Ranking, Elim aff just left of it)
 * and the overall win rate below it.
 *
 * @param item - One of the team's rows, from {@link findTeamEntries}.
 */
export function teamRadarData(item: ProfileEntry): TeamRadarPoint[] {
  const { entry, fieldSize, maxMatches } = item;
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  const rankScore = fieldSize <= 1 ? 100 : ((fieldSize - entry.rank) / (fieldSize - 1)) * 100;
  return [
    { metric: "Ranking", score: clamp(rankScore), display: `#${entry.rank} of ${fieldSize}` },
    {
      metric: "Elim neg",
      score: clamp(entry.negElimWinRate ?? 0),
      display: radarPercent(entry.negElimWinRate),
    },
    { metric: "Neg win", score: clamp(entry.negWinRate ?? 0), display: radarPercent(entry.negWinRate) },
    {
      metric: "Matches",
      score: clamp(maxMatches > 0 ? (entry.matches / maxMatches) * 100 : 0),
      display: `${entry.matches} of ${maxMatches} max`,
    },
    { metric: "Aff win", score: clamp(entry.affWinRate ?? 0), display: radarPercent(entry.affWinRate) },
    {
      metric: "Elim aff",
      score: clamp(entry.affElimWinRate ?? 0),
      display: radarPercent(entry.affElimWinRate),
    },
  ];
}

const WIN_RATE_KEYS = ["affWinRate", "negWinRate", "affElimWinRate", "negElimWinRate"] as const;

/**
 * Averages the four win-rate spokes across every entry in the group. A spoke
 * where every team recorded no rounds (null) collapses to "no rounds";
 * otherwise null is treated as 0, matching {@link teamRadarData}.
 */
function averagedWinRate(
  items: ProfileEntry[],
  key: (typeof WIN_RATE_KEYS)[number],
): { score: number; display: string } {
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  const raw = items.map((i) => i.entry[key]);
  const allNull = raw.every((v) => v === null);
  const avg = raw.reduce<number>((sum, v) => sum + (v ?? 0), 0) / items.length;
  return {
    score: clamp(avg),
    display: allNull ? "no rounds" : `${Math.round(avg)}%`,
  };
}

/**
 * Mean of each team's rank-score spoke across the group — i.e. the average
 * field percentile of the school's entries in this division.
 */
function averagedRankScore(items: ProfileEntry[], fieldSize: number): number {
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  const total = items.reduce((sum, item) => {
    const rankScore = fieldSize <= 1 ? 100 : ((fieldSize - item.entry.rank) / (fieldSize - 1)) * 100;
    return sum + clamp(rankScore);
  }, 0);
  return total / items.length;
}

/**
 * Mean of each team's matches-score spoke, expressed as a share of the
 * division's busiest entry.
 */
function averagedMatchesScore(items: ProfileEntry[], maxMatches: number): number {
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  const total = items.reduce(
    (sum, item) => sum + clamp(maxMatches > 0 ? (item.entry.matches / maxMatches) * 100 : 0),
    0,
  );
  return total / items.length;
}

/**
 * Six-spoke radar for a whole school in one division: the mean of every team's
 * individual {@link teamRadarData} scores, so the polygon shows the school's
 * collective profile rather than any single roster.
 *
 * @param items - All of the school's ranked rows in that division (from
 *   {@link findSchoolEntries}, filtered to one `datasetId`).
 */
export function schoolDivisionRadarData(items: ProfileEntry[]): TeamRadarPoint[] {
  const n = items.length;
  if (n === 0) return [];

  const fieldSize = items[0].fieldSize;
  const maxMatches = items[0].maxMatches;
  const bestRank = Math.min(...items.map((i) => i.entry.rank));
  const avgMatches = items.reduce((sum, i) => sum + i.entry.matches, 0) / n;

  const aff = averagedWinRate(items, "affWinRate");
  const neg = averagedWinRate(items, "negWinRate");
  const elimAff = averagedWinRate(items, "affElimWinRate");
  const elimNeg = averagedWinRate(items, "negElimWinRate");

  const clamp = (x: number) => Math.min(100, Math.max(0, x));

  return [
    { metric: "Ranking", score: clamp(averagedRankScore(items, fieldSize)), display: `#${bestRank} of ${fieldSize}` },
    { metric: "Elim neg", score: elimNeg.score, display: elimNeg.display },
    { metric: "Neg win", score: neg.score, display: neg.display },
    {
      metric: "Matches",
      score: clamp(averagedMatchesScore(items, maxMatches)),
      display: `${Math.round(avgMatches)} of ${maxMatches} max`,
    },
    { metric: "Aff win", score: aff.score, display: aff.display },
    { metric: "Elim aff", score: elimAff.score, display: elimAff.display },
  ];
}

/**
 * `"University of Michigan (MI)"` → `"Michigan"`: the NDT's state tag and
 * "University" dropped. A campus after " - " is kept as a word
 * (`"University of Texas - Austin"` → `"Texas Austin"`), since the shared
 * matcher would otherwise drop it as a city.
 */
function ndtCoreName(name: string): string {
  return name
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+-\s+|,/g, " ")
    .replace(/\buniversity\b|\bof\b|\bthe\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** How debaters shorten a state system's name, keyed by its core name. */
const NDT_SYSTEM_SHORT_NAMES: Record<string, string[]> = {
  california: ["UC", "Cal"],
  "california state": ["CSU", "Cal State"],
  texas: ["UT"],
  massachusetts: ["UMass"],
  "state new york": ["SUNY"],
};

/**
 * Each system's main campus, which a plain system name means: "Texas" is
 * UT Austin, never UT Arlington. A system listed here whose main campus
 * never attended (Wisconsin, Madison) still keeps its plain name off the
 * branch campuses.
 */
const NDT_FLAGSHIP_CAMPUSES: Record<string, string> = {
  california: "berkeley",
  texas: "austin",
  colorado: "boulder",
  illinois: "urbana-champaign",
  massachusetts: "amherst",
  nebraska: "lincoln",
  nevada: "reno",
  wisconsin: "madison",
};

/** Campus initials the circuit uses, keyed by the core system-and-campus name. */
const NDT_CAMPUS_ACRONYMS: Record<string, string[]> = {
  "california los angeles": ["UCLA"],
  "california santa barbara": ["UCSB"],
  "california irvine": ["UCI"],
  "california state long beach": ["CSULB"],
  "california state fullerton": ["CSUF"],
  "illinois chicago": ["UIC"],
  "illinois urbana-champaign": ["UIUC"],
  "missouri kansas city": ["UMKC"],
  "nevada las vegas": ["UNLV"],
  "texas arlington": ["UTA"],
  "texas dallas": ["UTD"],
  "texas san antonio": ["UTSA"],
};

interface NdtNameForms {
  /** Every spelling that names this school. */
  names: string[];
  /** A branch campus of a system with a different main campus. */
  branch: boolean;
}

/**
 * The spellings an NDT school goes by: its full and trimmed names and, for a
 * system campus (`"University of California - Berkeley"`), the circuit's
 * short forms (`"UC Berkeley"`) and, on the main campus, the bare system name.
 */
function ndtNameForms(name: string): NdtNameForms {
  const untagged = name.replace(/\([^)]*\)/g, " ").trim();
  const core = ndtCoreName(untagged);
  const names = [untagged.replace(/\s+-\s+/g, " "), core];
  const campusMatch = /^(.+?)\s+-\s+(.+)$/.exec(untagged);
  if (!campusMatch) return { names, branch: false };
  const system = ndtCoreName(campusMatch[1]);
  const campus = campusMatch[2].trim();
  const systemKey = system.toLowerCase();
  for (const short of NDT_SYSTEM_SHORT_NAMES[systemKey] ?? []) names.push(`${short} ${campus}`);
  names.push(...(NDT_CAMPUS_ACRONYMS[core.toLowerCase()] ?? []));
  const flagship = NDT_FLAGSHIP_CAMPUSES[systemKey];
  if (flagship === campus.toLowerCase()) {
    names.push(system, ...(NDT_SYSTEM_SHORT_NAMES[systemKey] ?? []));
  }
  return { names, branch: flagship !== undefined && flagship !== campus.toLowerCase() };
}

/**
 * The NDT school-history record for a ranked school, or `null` when the
 * school never attended. The NDT prints full names with a state tag
 * (`"Harvard University (MA)"`) where the rankings print `"Harvard"`, so the
 * best-scoring name wins; a weak (subset-word) match counts only when it is
 * the one candidate, so "Michigan" never lands on "Michigan State". The
 * matcher ignores "College", so a tie between a college and a university of
 * the same name ("Georgetown College (KY)" and "Georgetown University (DC)")
 * goes to the one whose "College" agrees with the rankings name: plain
 * "Georgetown" is the university, "Boston College" the college. A state
 * system's campuses answer to the circuit's short forms ("UC Berkeley",
 * "UTD"), and the bare system name ("Texas", "Cal") means the main campus.
 *
 * @param schools - Parsed `ndt-school-history.json`.
 * @param school - School name as the rankings spell it.
 */
export function findNdtSchoolHistory<T extends { school: string }>(schools: T[], school: string): T | null {
  const exact = schools.find((candidate) => candidate.school === school);
  if (exact) return exact;
  // The NDT is college-only: a high school ("Harvard-Westlake School") never has a record.
  if (schoolLevel(school) === "high-school") return null;
  const queries = [school.replace(/\s+-\s+/g, " "), ndtCoreName(school)];
  let best = 0;
  let candidates: T[] = [];
  for (const candidate of schools) {
    const forms = ndtNameForms(candidate.school);
    let score = 0;
    for (const name of forms.names) {
      for (const query of queries) score = Math.max(score, schoolMatchScore(name, query));
    }
    // "Texas" names every UT campus word-wise; only the main campus may take it.
    if (forms.branch && score < 2) score = 0;
    if (score === 0 || score < best) continue;
    if (score > best) candidates = [];
    best = score;
    candidates.push(candidate);
  }
  const wantsCollege = isCollegeName(school);
  const pick = candidates.find((candidate) => isCollegeName(candidate.school) === wantsCollege) ?? candidates[0];
  return best >= 2 || candidates.length === 1 ? (pick ?? null) : null;
}

/** Which circuits a school competes on: college (the NDT/CEDA record applies) and/or high school (the TOC record). */
export interface SchoolLevels {
  college: boolean;
  highSchool: boolean;
}

/**
 * Circuits a school's ranked entries come from: college policy (`cpd`) is
 * college, every other dataset high school. With no ranked entries (a school
 * a coach claimed), the name decides: "University" or "College" (but not
 * "College Prep") reads as college, anything else as high school, so a Texas
 * high school is never handed UT Austin's NDT record.
 *
 * @param entries - Output of {@link findSchoolEntries}.
 * @param name - The school's name, used when `entries` is empty.
 */
export function schoolLevels(entries: Pick<ProfileEntry, "datasetId">[], name = ""): SchoolLevels {
  if (entries.length === 0) {
    const college = /\b(university|college)\b/i.test(name) && !/\bcollege\s+prep/i.test(name);
    return { college, highSchool: !college };
  }
  return {
    college: entries.some((e) => e.datasetId === "cpd"),
    highSchool: entries.some((e) => e.datasetId !== "cpd"),
  };
}

/** The name says "College" (`"Boston College"`), which the matcher drops as filler. */
function isCollegeName(name: string): boolean {
  return /\bcollege\b/i.test(name);
}
