/**
 * @fileoverview UptimeRobot public status page + logo badge (light/dark).
 *
 * Replaces the old Better Stack monitor badge and `status.debate-ai.com`
 * status page. The homepage badge strip and the README mirror in
 * {@link ./readme-media} render the logo images; the site footer links
 * {@link STATUS_PAGE_URL} as a labelled Status row.
 *
 * @module features/status-badge
 */

/** UptimeRobot status page linked from the footer Status row and every status badge. */
export const STATUS_PAGE_URL =
  "https://stats.uptimerobot.com/V3HfCBM9de?utm_source=status_badge&utm_medium=referral";

/** Light-theme UptimeRobot logo badge (default `<img>` / non-dark media). */
export const STATUS_BADGE_SRC_LIGHT =
  "https://badge.uptimerobot.com/psp/c2c2d21885b0669b44405de2cf8d5e3a.svg?style=logo&theme=light";

/** Dark-theme UptimeRobot logo badge for `prefers-color-scheme: dark`. */
export const STATUS_BADGE_SRC_DARK =
  "https://badge.uptimerobot.com/psp/c2c2d21885b0669b44405de2cf8d5e3a.svg?style=logo&theme=dark";

/** Alt text on the status badge image (matches UptimeRobot embed). */
export const STATUS_BADGE_ALT = "Debate AI";
