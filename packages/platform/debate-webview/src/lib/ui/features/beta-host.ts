/**
 * @fileoverview Host gate for the homepage "beta — under development" badge.
 *
 * The short-domain host (`d.ebate.app`) is the in-progress surface; the
 * production brand host (`debate-ai.com`) stays clean. Hostname only — no
 * port — so a local override of the short domain still matches.
 *
 * @module features/beta-host
 */

/** Host that may show the homepage beta badge. */
export const BETA_DEVELOPMENT_HOST = "d.ebate.app";

/**
 * Whether `hostname` is the short-domain host that shows the beta badge.
 *
 * @param hostname - `window.location.hostname` (or an equivalent).
 */
export function isBetaDevelopmentHost(hostname: string): boolean {
  return hostname.trim().toLowerCase() === BETA_DEVELOPMENT_HOST;
}
