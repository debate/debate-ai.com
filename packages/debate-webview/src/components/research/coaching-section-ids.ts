/**
 * @fileoverview The Coaching tab ids of Prep Tools (`/research`).
 *
 * The Coaching page (`/coaching`) merged into Prep Tools as its "Coaching" tab
 * group, under the same `?section=` ids. Kept free of React (and of
 * `"use client"`) so type-only importers and server redirects stay cheap.
 *
 * @module components/research/coaching-section-ids
 */

/** One Coaching tab per coach tool. Also the `?section=` URL values. */
export type CoachingSectionId =
  | "workspace"
  | "ai-coach"
  | "programs"
  | "calendar"
  | "materials"
  | "predictions"
  | "laptopless"
  | "institute"

/**
 * The Prep Tools URL for one coaching tab.
 *
 * @param section - The tab to open.
 */
export function coachingHref(section: CoachingSectionId): string {
  return section === "workspace" ? "/research?section=workspace" : `/research?section=${section}`
}
