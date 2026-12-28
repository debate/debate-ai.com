/**
 * Tab ids and URLs of the Practice page (`/practice/debates`). A plain
 * module (not the `"use client"` page) so the Next app's server pages and
 * sidebar links can read it to target each section directly.
 *
 * @module components/practice/practice-debates-sections
 */

/** The page's own route. */
export const PRACTICE_DEBATES_HREF = "/practice/debates"

/** One section per tool group. Also the `?section=` values. */
export type PracticeDebatesSectionId =
  | "practice"
  | "challenges"
  | "drills"
  | "partners"
  | "topics"
  | "judges"
  | "statistics"

/**
 * The Practice URL for one section. Always carries `?section=<id>` so
 * sidebar links override any section remembered in localStorage.
 *
 * @param section - The section to open.
 */
export function practiceDebatesHref(section: PracticeDebatesSectionId): string {
  return `${PRACTICE_DEBATES_HREF}?section=${section}`
}
