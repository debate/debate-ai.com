/**
 * @fileoverview When the weekly digest is due.
 *
 * The Worker fires `DIGEST_CRON` every Tuesday; the run sends only when at
 * least one week (less a little slack for cron jitter) has passed since the
 * last send, so a missed tick rolls into the next Tuesday instead of stacking.
 */

import { DAY_MS, DIGEST_INTERVAL_DAYS } from "./build";

/** Tuesdays at 15:00 UTC. Must also be listed under `triggers.crons` in wrangler.jsonc. */
export const DIGEST_CRON = "0 15 * * TUE";
const CRON_DAY = 2;
const CRON_HOUR_UTC = 15;

/** A tick may land a little before or after the previous one's anniversary. */
export const DIGEST_SLACK_MS = 12 * 60 * 60 * 1000;
export const DIGEST_INTERVAL_MS = DIGEST_INTERVAL_DAYS * DAY_MS;

/** Whether a week has passed since the last send (or nothing was ever sent). */
export function isDigestDue(lastSentAtMs: number | null, nowMs: number): boolean {
  return lastSentAtMs === null || nowMs - lastSentAtMs >= DIGEST_INTERVAL_MS - DIGEST_SLACK_MS;
}

/** The first `DIGEST_CRON` tick at or after `fromMs`. */
export function nextCronTick(fromMs: number): number {
  const from = new Date(fromMs);
  const tick = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), CRON_HOUR_UTC);
  const daysAhead = (CRON_DAY - new Date(tick).getUTCDay() + 7) % 7;
  let next = tick + daysAhead * DAY_MS;
  if (next < fromMs) next += 7 * DAY_MS;
  return next;
}

/**
 * When the next digest would go out, whether or not sending is on: the first
 * tick after a week has passed since the last send, and never in the past.
 */
export function nextScheduledSend(lastSentAtMs: number | null, nowMs: number): number {
  const earliest = lastSentAtMs === null ? nowMs : lastSentAtMs + DIGEST_INTERVAL_MS - DIGEST_SLACK_MS;
  return nextCronTick(Math.max(earliest, nowMs));
}
