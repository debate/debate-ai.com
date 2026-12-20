/**
 * @fileoverview The Practice tab id of Teamwork (`/research`).
 *
 * The Coach Workspace's Practice stage moved out of Coaching into its own
 * Teamwork group. Kept free of React so type-only importers stay cheap.
 *
 * @module components/research/practice-section-ids
 */

/** The Practice tab. Also the `?section=` URL value. */
export type PracticeSectionId = "practice"

/**
 * The Teamwork URL for the Practice tab.
 *
 * @param section - The tab to open.
 */
export function practiceHref(section: PracticeSectionId = "practice"): string {
  return `/research?section=${section}`
}
