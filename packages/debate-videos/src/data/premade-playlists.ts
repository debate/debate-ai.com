/**
 * @fileoverview The pre-made playlists: the "Greatest …" playlists, one per
 * division; the "Top 10 … Lectures" playlists, one per lecture category
 * (except Miscellaneous); and "Greatest of All Time 300".
 *
 * These are read-only: a user cannot rename or delete them, cannot add their
 * own videos to them, and they do not count toward the 50-playlist limit.
 *
 * **How they are populated.** A pre-made playlist stores no video ids. Its
 * membership is a *query over the library*, the same filters `useVideoFeed`
 * already sends to `/api/videos` (or answers from the cached index), so it is
 * deterministic, costs no new endpoint or table, and follows the library:
 *
 * - **Division playlists** — the Greatest of All-Time top picks (the
 *   `isTopPick` flag the library already carries, the set that backs
 *   `/videos/goat`) whose debate style is the division's.
 * - **Lecture-category playlists** — the 10 most viewed lectures of a category,
 *   by view count.
 * - **Greatest of All Time 300** — every top pick, whatever its division, by
 *   view count, capped at {@link GREATEST_OF_ALL_TIME_LIMIT}. The library has
 *   no per-video rank (the Hall of Fame badge number is chronological), so
 *   view count is the order. With fewer top picks than the cap it lists them all.
 *
 * **Curating one by hand.** Give an entry `videoIds` and that exact list wins
 * over the query (the feed is then an id allow-list, like My Favorites). Edit
 * {@link PREMADE_PLAYLIST_CURATED_IDS} below to ship a hand-picked list for a
 * playlist without touching any other code.
 *
 * **Limits.** A query with no matches lists nothing (the page says so). The
 * ranked playlists fix their own order and cap, whatever the page's sort.
 *
 * @module data/premade-playlists
 */

import { DEBATE_STYLE_LABELS, type DebateStyle } from "../types/videos";

/** Which family a pre-made playlist belongs to. */
export type PremadePlaylistKind = "division" | "lecture-category" | "all-time";

/** One read-only, pre-made playlist. */
export interface PremadePlaylist {
  /** Stable id, e.g. `greatest-pf`; also the value stored as the selection. */
  id: string;
  /** Display name, e.g. `Greatest PF`. */
  name: string;
  kind: PremadePlaylistKind;
  /** What the playlist holds, for the summary line: "PF top picks". */
  description: string;
  /** The sentence shown when the query matches nothing. */
  emptyHint: string;
  /** The division's numeric debate style (division playlists). */
  style?: DebateStyle;
  /** The lecture category's slug (lecture-category playlists). */
  categoryKey?: string;
  /** Most videos the playlist lists, in view-count order; unset for no cap. */
  limit?: number;
  /** Hand-picked video ids that replace the query, when set. */
  videoIds?: readonly string[];
}

/**
 * Hand-picked lists, keyed by {@link PremadePlaylist.id}. Empty by default:
 * every playlist uses its query until someone curates it here.
 *
 * @example
 * ```ts
 * { "greatest-pf": ["abc123XYZ00", "def456UVW11"] }
 * ```
 */
export const PREMADE_PLAYLIST_CURATED_IDS: Readonly<Record<string, readonly string[]>> = {};

/** Divisions that get a "Greatest" playlist, in menu order. */
const PREMADE_DIVISIONS: readonly DebateStyle[] = [2, 3, 1, 4];

/** Most videos "Greatest of All Time 300" lists. */
export const GREATEST_OF_ALL_TIME_LIMIT = 300;

/** Videos in each "Top 10 … Lectures" playlist. */
export const TOP_LECTURES_LIMIT = 10;

/** `Greatest of All Time 300` and its stable id. */
export const GREATEST_OF_ALL_TIME_ID = "greatest-of-all-time-300";

/**
 * Every classifier lecture shelf that gets a "Top 10 … Lectures" playlist
 * (all of {@link LECTURE_CATEGORIES} except Miscellaneous).
 *
 * The first five keep the original order and ids shipped when only those
 * shelves had playlists. The rest follow production view totals (Dec 2026)
 * so the menu lists the busiest shelves next. Names and ids stay fixed here
 * rather than being recomputed; the videos inside each still follow the live
 * view counts.
 */
export const TOP_LECTURE_CATEGORIES: readonly { label: string; key: string }[] = [
  // Original five (stable ids).
  { label: "NSDA Speech", key: "nsda_speech" },
  { label: "Novice & Introductory", key: "novice___introductory" },
  { label: "Negative Strategy", key: "negative_strategy" },
  { label: "Documentaries & Culture", key: "documentaries___culture" },
  { label: "Topic Lectures", key: "topic_lectures" },
  // Remaining shelves, most-viewed first (plus new topic / speech-event shelves).
  { label: "Mock Trial", key: "mock_trial" },
  { label: "Demo Debates", key: "demo_debates" },
  { label: "Judge & Tournament Skills", key: "judge___tournament_skills" },
  { label: "Philosophy & IR Theory", key: "philosophy___ir_theory" },
  { label: "Affirmative Strategy", key: "affirmative_strategy" },
  { label: "Speech", key: "speech" },
  { label: "Speaking & Delivery", key: "speaking___delivery" },
  { label: "Counterplans & Theory", key: "counterplans___theory" },
  { label: "Public Forum", key: "public_forum" },
  { label: "Camp & Coaching Advice", key: "camp___coaching_advice" },
  { label: "Critique / Critical Theory", key: "critique___critical_theory" },
  { label: "Research & Flowing", key: "research___flowing" },
  { label: "Congress", key: "congress" },
  { label: "Topicality & Framework", key: "topicality___framework" },
  { label: "WSD", key: "wsd" },
  { label: "Impact Calculus & Evidence", key: "impact_calculus___evidence" },
  { label: "Disadvantages", key: "disadvantages" },
  { label: "LD Lectures", key: "ld_lectures" },
  { label: "Open Super Debates", key: "open_super_debates" },
  { label: "Parli", key: "parli" },
  { label: "Theory", key: "theory" },
  { label: "ACC", key: "acc" },
  { label: "PF Topic Lectures", key: "pf_topic_lectures" },
  { label: "LD Topic Lectures", key: "ld_topic_lectures" },
  { label: "Policy Topic Lectures", key: "policy_topic_lectures" },
  { label: "Original Oratory", key: "original_oratory" },
  { label: "Extemporaneous", key: "extemporaneous" },
  { label: "Interpretation", key: "interpretation" },
  { label: "Informative Speaking", key: "informative_speaking" },
  { label: "Big Questions", key: "big_questions" },
];

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/**
 * Builds the playlist list, in the order the menu shows them: the division
 * playlists (named from the library's own labels so the wording never drifts
 * from the filters and badges elsewhere), then the top lecture categories,
 * then Greatest of All Time 300 last.
 */
export function buildPremadePlaylists(
  curated: Readonly<Record<string, readonly string[]>> = PREMADE_PLAYLIST_CURATED_IDS,
): PremadePlaylist[] {
  const withCurated = (playlist: PremadePlaylist): PremadePlaylist => {
    const videoIds = curated[playlist.id];
    return videoIds ? { ...playlist, videoIds } : playlist;
  };

  const divisions = PREMADE_DIVISIONS.map((style) => {
    const division = DEBATE_STYLE_LABELS[style];
    return withCurated({
      id: `greatest-${slug(division)}`,
      name: `Greatest ${division}`,
      kind: "division",
      description: `${division} top picks`,
      emptyHint: `It lists the ${division} rounds and lectures marked as Greatest of All-Time picks.`,
      style,
    });
  });

  const lectures = TOP_LECTURE_CATEGORIES.map(({ label, key }) => {
    const title = /lectures$/i.test(label) ? label : `${label} Lectures`;
    return withCurated({
      id: `top-10-${slug(title)}`,
      name: `Top 10 ${title}`,
      kind: "lecture-category",
      description: `the ${TOP_LECTURES_LIMIT} most viewed ${label} lectures`,
      emptyHint: `It lists the ${TOP_LECTURES_LIMIT} most viewed lectures in ${label}.`,
      categoryKey: key,
      limit: TOP_LECTURES_LIMIT,
    });
  });

  const allTime = withCurated({
    id: GREATEST_OF_ALL_TIME_ID,
    name: `Greatest of All Time ${GREATEST_OF_ALL_TIME_LIMIT}`,
    kind: "all-time",
    description: `the ${GREATEST_OF_ALL_TIME_LIMIT} greatest rounds of all time`,
    emptyHint: "It lists every video marked as a Greatest of All-Time pick.",
    limit: GREATEST_OF_ALL_TIME_LIMIT,
  });

  return [...divisions, ...lectures, allTime];
}

/** Every pre-made playlist, in the order the menus list them. */
export const PREMADE_PLAYLISTS: readonly PremadePlaylist[] = buildPremadePlaylists();

/** Looks a pre-made playlist up by id. */
export function findPremadePlaylist(id: string | null | undefined): PremadePlaylist | undefined {
  return id ? PREMADE_PLAYLISTS.find((playlist) => playlist.id === id) : undefined;
}

/** The name of every pre-made playlist, lower-cased, for name collisions. */
export function premadePlaylistNames(): string[] {
  return PREMADE_PLAYLISTS.map((playlist) => playlist.name.toLowerCase());
}
