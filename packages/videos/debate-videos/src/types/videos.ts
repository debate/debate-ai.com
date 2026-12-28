import type {
  DebateTopicYear,
  VideoDebateStyle,
} from "@debate-ai/rankings/src/topics/debate-topics";

export type {
  DebateTopicYear,
  SeasonalTopic,
  VideoDebateStyle,
} from "@debate-ai/rankings/src/topics/debate-topics";

/**
 * Video data tuple:
 * [videoId, title, date, channel, viewCount, description, style?, tournament?, roundLevel?, affTeam?, negTeam?, affWin?, judgeDecision?, arg1AC?, arg2NR?, isTopPick?, speechDocsUrl?, seasonYear?, stackKey?, stackPosition?, computedTitle?, demoStyle?]
 *
 * For lectures, index 6 can be either a {@link VideoDebateStyle} number OR a category string.
 * `seasonYear` (index 17) is the competition season the video's publish date
 * falls in (e.g. `2025` for the 2024-25 season), 0 for legacy/unparseable
 * dates. `stackKey` (index 18) names the stacked playlist this video shares a
 * grid slot with and `stackPosition` (index 19) is its place in it; both are
 * null — and usually absent, since the tuple is trimmed — for a video that
 * stands on its own. `computedTitle` (index 20) is the round's standardized
 * title (see `computed-title.ts` in `@debate-ai/videos`). `demoStyle` (index
 * 21) is the {@link VideoDebateStyle} of a "Demo Debates" lecture, resolved
 * from the admin's pick or the title (see `data/demo-style.ts`); absent for
 * every other video.
 */
export type VideoType = [
  /** 0 — YouTube video id. */
  string,
  /** 1 — Title. */
  string,
  /** 2 — Publish date. */
  string,
  /** 3 — Channel name. */
  string,
  /** 4 — View count. */
  number,
  /** 5 — Description. */
  string,
  /** 6 — Debate style, or a category string for a lecture. */
  (VideoDebateStyle | string)?,
  /** 7 — Tournament name. */
  (string | null)?,
  /** 8 — Round level. */
  (string | null)?,
  /** 9 — Affirmative team. */
  (string | null)?,
  /** 10 — Negative team. */
  (string | null)?,
  /** 11 — Whether the affirmative won. */
  (boolean | null)?,
  /** 12 — The judge's decision. */
  (string | null)?,
  /** 13 — First affirmative constructive argument. */
  (string | null)?,
  /** 14 — Second negative rebuttal argument. */
  (string | null)?,
  /** 15 — Whether the video is a top pick. */
  boolean?,
  /** 16 — URL of the round's speech documents. */
  (string | null)?,
  /** 17 — Competition season year. */
  number?,
  /** 18 — Stacked playlist key. */
  (string | null)?,
  /** 19 — Position within the stacked playlist. */
  (number | null)?,
  /**
   * 20 — Computed title: the round's standardized name, e.g. `"2026 Harvard
   * Quarters: Iowa #6 Eltyeb & Weimar vs Emory #1 Gallagher & Young"`. Null
   * for a lecture, or a round the fill hasn't reached yet.
   */
  (string | null)?,
  /**
   * 21 — Format of a "Demo Debates" lecture; makes its watch page a round
   * page. Absent for rounds and other lectures.
   */
  (VideoDebateStyle | null)?,
];

/** A topic year with its year coerced to a number. */
export type TopicType = DebateTopicYear & {
  /** The year as a number. */
  year: number;
};

/** The champions of one competition year. */
export type ChampionType = {
  /** The year. */
  year: number;
  /** NDT champion. */
  ndt_champion?: string;
  /** High-school policy champion. */
  policy_champion?: string;
  /** Lincoln-Douglas champion. */
  ld_champion?: string;
  /** Public Forum champion. */
  pf_champion?: string;
};

/** Sort modes accepted by the feed; anything else falls back to recency. */
export type VideoSortOrder = "Views" | "Recency";

/** Filter/pagination parameters accepted by `GET /api/videos`. */
export interface VideoQueryParams {
  /** Restrict to one asset family; `"all"` (default) spans both. */
  source?: "round" | "lecture" | "all";
  /**
   * Keep only rows without a numeric debate style — the "All Lectures" rule
   * the lectures page applies when no style filter is active.
   */
  lecturesOnly?: boolean;
  /** Keep only top-pick videos. */
  topPicksOnly?: boolean;
  /** Lecture category slug (see `normalizeCategoryKey`). */
  categoryKey?: string | null;
  /** Numeric debate style filter (1–4). */
  style?: number | null;
  /** Season filter: a four-digit year string, `"legacy"`, or empty for all. */
  year?: string | null;
  /** Free-text search over title, channel and description. */
  q?: string | null;
  /**
   * Restrict to rows whose `channel` equals this string (case-insensitive).
   * Used by followed channels on My Playlists so the feed matches the channel
   * badge without free-text false positives from `q`.
   */
  channel?: string | null;
  /**
   * Restrict to rows whose `tournament` field contains this substring
   * (case-insensitive) — a narrower match than `q`, which also scans
   * the title, channel and description and so can pull in videos that merely
   * mention the tournament rather than belonging to it.
   */
  tournament?: string | null;
  /**
   * Restrict to rounds a given school or team debated in. A video matches when
   * any of these phrases appears, as whole words, in its aff or neg team — or,
   * for a video with neither team recorded, in its title. Unlike `q` the
   * description and channel are never searched. Phrases under four characters
   * (shorthand like `"sj"`) must open the field rather than appear anywhere in
   * it, so they cannot hit a team's initials. See `competitorMatches`.
   */
  competitors?: string[] | null;
  /** Restrict to any of these numeric debate styles (1–4); lectures never match. */
  styles?: number[] | null;
  /** Restrict to an explicit id list — used by the favourites-only filter. */
  ids?: string[] | null;
  /**
   * Drop an explicit id list — used to keep hidden videos out of both the
   * grid and the season/style facet counts, without affecting search (which
   * still needs to surface a hidden video so it can be unhidden).
   */
  excludeIds?: string[] | null;
  /**
   * Drop rounds in these debate styles — used by results "Hide categories".
   * Lectures with no numeric style are kept.
   */
  excludeStyles?: number[] | null;
  /**
   * Drop videos filed under these lecture category slugs — used by results
   * "Hide categories". Ignored when a single `categoryKey` filter is set so
   * own-page access still works.
   */
  excludeCategories?: string[] | null;
  /** Sort order; defaults to recency. */
  sort?: string | null;
  /** Page size. */
  limit?: number;
  /** Zero-based offset of the page. */
  offset?: number;
  /** Keyset cursor from the previous page. */
  cursor?: string | null;
}

/** Per-dimension counts backing the season and style dropdowns. */
export interface VideoFacets {
  /** Count per season key (`"2026"`, …, plus `"legacy"`). */
  yearCounts: Record<string, number>;
  /** Count per numeric debate style. */
  styleCounts: Record<number, number>;
}

/** One lecture-category card: label, slug, size and popularity. */
export interface LectureCategoryFacet {
  /** Category slug. */
  key: string;
  /** Display name. */
  label: string;
  /** Videos in the category. */
  count: number;
  /**
   * Unwatched videos in the category published in the last two weeks. Shown as
   * a yellow badge beside the total on category links; shrinks as the viewer
   * watches those uploads.
   */
  newCount: number;
  /** The highest view count of any video in it. */
  maxViews: number;
}

/** Which family a search suggestion chip came from. */
export type VideoSuggestionKind = "keyword" | "tournament";

/** One search-suggestion chip: the term to search for and how many videos it hits. */
export interface VideoSuggestion {
  /** Text placed into the search box when the chip is clicked. */
  label: string;
  /** Number of videos in the library the term matches. */
  count: number;
  /** Whether the chip is a debate keyword or a tournament name. */
  kind: VideoSuggestionKind;
}

/** Popular search terms offered in the video search autocomplete. */
export interface VideoSuggestions {
  /** Curated debate terms, only those the library actually has videos for. */
  keywords: VideoSuggestion[];
  /** Tournament names taken from the library itself, biggest first. */
  tournaments: VideoSuggestion[];
}

/** One page of the paginated `/api/videos` feed. */
export type VideoFeedResponse = {
  /** The videos in this page. */
  videos: VideoType[];
  /** Total matches for the request's filters, across every page. */
  total: number;
  /** Zero-based offset of this page. */
  offset: number;
  /** Page size the server applied. */
  limit: number;
  /** Whether a further page exists. */
  hasMore: boolean;
  /** Cursor for the next page, when the SQL backend served a keyset page. */
  nextCursor?: string | null;
  /** Season/style dropdown counts, present when `facets=1` was requested. */
  facets?: VideoFacets;
  /** Which backend answered — `"sql"`, or `"json"` before the table is seeded. */
  backend: string;
};

/** Library-wide video totals used by the quick-link cards. */
export type VideoCounts = {
  /** Every video in the library. */
  total: number;
  /** Videos of rounds. */
  rounds: number;
  /** Videos ingested from the lectures asset. */
  lectures: number;
  /** Videos with no numeric debate style — the "All Lectures" tab. */
  lecturesOnly: number;
  /** Videos flagged as top picks. */
  topPicks: number;
  /** Count per numeric debate style. */
  byStyle: Record<number, number>;
  /** Unwatched top picks published in the last two weeks. */
  newTopPicks: number;
  /** Per-style count of unwatched videos published in the last two weeks. */
  newByStyle: Record<number, number>;
};

/** Response of `/api/videos/meta` — the small, fetch-once page metadata. */
export type VideoMetaResponse = {
  /** Library-wide totals. */
  counts: VideoCounts;
  /** Lecture category cards. */
  lectureCategories: LectureCategoryFacet[];
  /** Popular keyword and tournament searches for the search autocomplete. */
  suggestions?: VideoSuggestions;
  /** Debate topics by year. */
  topics?: TopicType[];
  /** Champions by year. */
  champions?: ChampionType[];
  /** Per-year debate history entries, loosely typed. */
  history?: Record<string, any>;
  /** Which backend answered — `"sql"`, or `"json"` before the table is seeded. */
  backend: string;
};

/** Response of `/api/videos/stacks` — members of the requested stacks. */
export type VideoStacksResponse = {
  /** Members per stack key, ordered primary-first. */
  stacks: Record<string, VideoType[]>;
  /** Which backend answered — `"sql"`, or `"json"` before the table is seeded. */
  backend: string;
};

/** Union of all valid video page category identifiers. */
export type CategoryType =
  | "rounds"
  | "lectures"
  | "topPicks"
  /** The videos this browser (or account) has actually watched. */
  | "history"
  | "dictionary"
  | "leaderboard"
  | "statistics";

/** Debate style/format category */
export type DebateStyle = VideoDebateStyle;

/** Display labels for each debate style */
export const DEBATE_STYLE_LABELS: Record<DebateStyle, string> = {
  2: "PF",
  3: "LD",
  1: "Policy",
  4: "College",
  5: "Worlds",
  6: "Atlantic",
  8: "Parliamentary",
  9: "Congress",
  10: "Mock Trial",
  11: "Extemp rounds",
  7: "Misc",
};

/**
 * How a stored lecture category reads on screen, where the two differ. The
 * stored label (and the `/lectures/wsd` slug made from it) stays as it is, so
 * old links and the classifier keep working; only the card and chip text
 * change.
 */
export const LECTURE_CATEGORY_DISPLAY_LABELS: Readonly<Record<string, string>> = {
  WSD: "Worlds",
  "Public Forum": "Forum Lectures",
  "LD Lectures": "LD Lectures",
  "Research & Flowing": "Research & Evidence",
  Theory: "Theory",
  Extemporaneous: "Extemp lectures",
};

/**
 * @param label - A lecture category as stored, e.g. `"WSD"`.
 * @returns The label to show, e.g. `"Worlds"`; other labels pass through.
 */
export function lectureCategoryDisplayLabel(label: string): string {
  return LECTURE_CATEGORY_DISPLAY_LABELS[label] ?? label;
}

/**
 * The order the style dropdowns list {@link DEBATE_STYLE_LABELS} in. Object
 * keys that are integers always enumerate in numeric order, so menus read
 * this list instead: Parli and Congress sit with the other formats (after WSD
 * and ACC), ahead of Misc, even though their numbers came later.
 */
export const DEBATE_STYLE_ORDER: readonly DebateStyle[] = [2, 3, 1, 4, 5, 6, 8, 9, 10, 11, 7];
