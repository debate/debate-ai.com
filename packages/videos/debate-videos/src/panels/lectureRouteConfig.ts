/**
 * @fileoverview Route configuration for /videos/[category] path slugs.
 * Maps URL path segments to panel state overrides (style filter, active view,
 * favorites flag).
 * @module components/debate/DebateVideos/panels/lectureRouteConfig
 */

import type { CategoryType, DebateStyle } from "../types/videos"
import { STYLE_FOR_CATEGORY_KEY } from "../data/video-query"

/**
 * Shape of per-slug state overrides applied when navigating to
 * `/videos/<slug>`.1
 */
export interface SlugState {
  /** DebateStyle filter to apply (1=Policy, 2=PF, 3=LD, 4=College, 5=WSD, 6=ACC, 7=Misc, 8=Parli, 9=Congress, 10=Mock Trial, 11=Extemp rounds). */
  style?: DebateStyle
  /** Active category view override. */
  view?: CategoryType
  /** When `true`, enables the favorites-only filter. */
  favorites?: boolean
  /**
   * When `true`, the listing is limited to lectures even though the route is a
   * favorites one. Favorites routes otherwise list rounds and lectures alike.
   */
  lecturesOnly?: boolean
  /**
   * When `true`, the listing is every debate round of every format combined
   * (`/videos/rounds`, "Debate Rounds"): no style filter, rounds only.
   */
  roundsOnly?: boolean
}

/**
 * Maps lower-cased URL path slugs to initial panel state.
 * Unknown slugs are treated as lecture-category IDs (e.g. `/videos/topic_lectures`).
 */
export const SLUG_MAP: Record<string, SlugState> = {
  policy: { style: 1 },
  ld: { style: 3 },
  pf: { style: 2 },
  college: { style: 4 },
  rounds: { view: "lectures", roundsOnly: true },
  "goat": { view: "topPicks" },
  // The old address; the Worker redirects it to `/videos/goat`, and this
  // keeps any casing the redirect does not match rendering the same view.
  toppicks: { view: "topPicks" },
  favoritedebates: { favorites: true },
  favoritelectures: { favorites: true, view: "lectures", lecturesOnly: true },
  favorites: { favorites: true },
  dictionary: { view: "dictionary" },
  rankings: { view: "leaderboard" },
  statistics: { view: "statistics" },
  stats: { view: "statistics" },
  lectures: { view: "lectures" },
  history: { view: "history" },
  watchhistory: { view: "history" },
}


/**
 * Routes outside `/videos/[category]` that render the same page, and the slug
 * each one stands for. The lecture library and the two reference views live
 * under their sidebar category (`/lectures`, `/topics`, `/practice/...`) rather
 * than as `/videos/<slug>`, so there is no `category` param to read the view from.
 */
export const PATH_SLUGS: Record<string, string> = {
  "/lectures": "lectures",
  "/practice/rankings": "rankings",
  "/topics": "statistics",
  // Older Topics & Statistics addresses, kept rendering the same view — see
  // `redirects()` in `apps/debate-web/next.config.mjs`, which 308s them under Next.
  "/practice/statistics": "statistics",
  "/research/topics": "statistics",
}

/**
 * The lower-cased slug the page is showing: the route's `category` param when
 * it has one (`/videos/pf`, `/lectures/topic_lectures`), otherwise the slug the
 * path itself stands for ({@link PATH_SLUGS}), otherwise `undefined` (`/videos`).
 */
export function librarySlug(
  category: string | string[] | undefined,
  pathname: string | null | undefined,
): string | undefined {
  if (typeof category === "string") return category.toLowerCase()
  if (Array.isArray(category) && category.length > 0) return String(category[0]).toLowerCase()
  const path = pathname?.replace(/\/+$/, "") ?? ""
  return PATH_SLUGS[path]
}

/**
 * Collections that hold debate *rounds*, not lectures, though they are reached
 * like a lecture category (an unknown `/videos/<slug>` is read as a category
 * id). ACC is the ACC Debate Tournament's rounds: they list with the round
 * rows (aff vs neg, tournament, round) instead of the lecture table, stay out
 * of the lecture category bar, and live at `/videos/acc` — `/lectures/acc`
 * redirects there (see `ROUND_VIDEO_SLUGS` in debate-search-evidence's
 * `routes/category-paths.ts`). Congress (congressional debate) is the same
 * kind of shelf, at `/videos/congress`. Parli and Mock Trial are split into
 * separate rounds (`/videos/parli`, `/videos/mock_trial`) and lectures
 * (`/lectures/parli`, `/lectures/mock_trial`) shelves, so neither belongs here.
 */
export const ROUND_COLLECTION_KEYS: ReadonlySet<string> = new Set(["acc", "congress"])

/** Whether a category id or slug is a {@link ROUND_COLLECTION_KEYS} collection. */
export function isRoundCollection(categoryId: string | null | undefined): boolean {
  return !!categoryId && ROUND_COLLECTION_KEYS.has(categoryId.toLowerCase())
}

/**
 * Where a lecture category lives: `/lectures` for all of them,
 * `/lectures/<id>` for one.
 */
export function lectureCategoryHref(categoryId: string): string {
  if (isRoundCollection(categoryId)) return `/videos/${encodeURIComponent(categoryId.toLowerCase())}`
  return categoryId === "all" ? "/lectures" : `/lectures/${encodeURIComponent(categoryId)}`
}

/**
 * Whether the listing is limited to lectures (videos without a numeric debate
 * style). "All Lectures" (`/lectures`) is: rounds surface through the style
 * filter and the category tabs instead. Bare `/videos` (no slug) is "All
 * Videos", rounds and lectures.
 *
 * Skill / topic lecture shelves (`/lectures/novice___introductory`, Parli
 * lectures, Mock Trial practice, …) stay lectures-only so a round that still
 * carries a leftover lecture `category_key` (style set, category not cleared)
 * never appears there. Dual-shelf format collections in
 * {@link STYLE_FOR_CATEGORY_KEY} (WSD, ACC, Congress) list rounds and lectures
 * together.
 *
 * The favorites routes share the lectures view internally but list both
 * libraries — My Favorites has a Lectures and a Rounds table — unless the slug
 * itself asks for lectures only (`/videos/favoritelectures`).
 */
export function isLecturesOnlyListing(
  slug: string | undefined,
  view: CategoryType,
  selectedCategory: string,
  style: DebateStyle | "" | null | undefined,
): boolean {
  if (view !== "lectures" || style) return false
  const category = selectedCategory.toLowerCase()
  // Dual-shelf format collections keep rounds beside their lectures.
  if (category !== "all" && Object.prototype.hasOwnProperty.call(STYLE_FOR_CATEGORY_KEY, category)) {
    return false
  }
  // Every other lecture category — including Parli lectures and Mock Trial
  // practice — is lectures-only so leftover hybrid rows cannot leak into it.
  if (category !== "all") return true
  if (slug === undefined) return false
  const slugState = SLUG_MAP[slug]
  if (slugState?.roundsOnly) return false
  if (slugState?.favorites) return slugState.lecturesOnly === true
  return true
}

/**
 * Whether `/videos/parli` should list recorded Parliamentary Debate rounds
 * (style 8) rather than the lecture category of the same slug. `/lectures/parli`
 * stays a lecture shelf; both routes share the category param.
 */
export function isParliRoundsPath(
  slug: string | undefined,
  pathname: string | null | undefined,
): boolean {
  if (slug?.toLowerCase() !== "parli") return false
  const path = pathname?.replace(/\/+$/, "") ?? ""
  return path === "/videos/parli" || path.startsWith("/videos/parli/")
}

/**
 * Whether `/videos/mock_trial` should list competitive Mock Trial rounds
 * (style 10) rather than the lecture category of the same slug. `/lectures/mock_trial`
 * stays a lecture shelf; both routes share the category param.
 */
export function isMockTrialRoundsPath(
  slug: string | undefined,
  pathname: string | null | undefined,
): boolean {
  if (slug?.toLowerCase() !== "mock_trial") return false
  const path = pathname?.replace(/\/+$/, "") ?? ""
  return path === "/videos/mock_trial" || path.startsWith("/videos/mock_trial/")
}

/**
 * Whether `/videos/extemp` (or `/videos/extemp_rounds`) should list
 * competitive Extemp rounds (style 11) rather than a lecture category.
 * Extemp lectures stay on `/lectures/extemporaneous`.
 */
export function isExtempRoundsPath(
  slug: string | undefined,
  pathname: string | null | undefined,
): boolean {
  const normalized = slug?.toLowerCase()
  if (normalized !== "extemp" && normalized !== "extemp_rounds") return false
  const path = pathname?.replace(/\/+$/, "") ?? ""
  return path === `/videos/${normalized}` || path.startsWith(`/videos/${normalized}/`)
}

/**
 * Whether the slug is Debate Rounds (`/videos/rounds`): the round videos of all
 * formats in one listing, the lecture library's Formats section above it.
 */
export function isRoundsListing(slug: string | undefined): boolean {
  return slug !== undefined && SLUG_MAP[slug]?.roundsOnly === true
}
