/**
 * @fileoverview When the monthly digest is due.
 *
 * The Worker fires `DIGEST_CRON` on the 1st of each month; the run sends only
 * when at least one month (less a little slack for cron jitter) has passed
 * since the last send, so a missed tick rolls into the next 1st instead of
 * stacking.
 */

import { DAY_MS, DIGEST_INTERVAL_DAYS } from "./build";

/** 1st of each month at 15:00 UTC. Must also be listed under `triggers.crons` in wrangler.jsonc. */
export const DIGEST_CRON = "0 15 1 * *";
const CRON_DAY_OF_MONTH = 1;
const CRON_HOUR_UTC = 15;

/** A tick may land a little before or after the previous one's anniversary. */
export const DIGEST_SLACK_MS = 12 * 60 * 60 * 1000;
export const DIGEST_INTERVAL_MS = DIGEST_INTERVAL_DAYS * DAY_MS;

/** Whether a month has passed since the last send (or nothing was ever sent). */
export function isDigestDue(lastSentAtMs: number | null, nowMs: number): boolean {
  return lastSentAtMs === null || nowMs - lastSentAtMs >= DIGEST_INTERVAL_MS - DIGEST_SLACK_MS;
}

/** The first `DIGEST_CRON` tick (1st of the month, 15:00 UTC) at or after `fromMs`. */
export function nextCronTick(fromMs: number): number {
  const from = new Date(fromMs);
  let year = from.getUTCFullYear();
  let month = from.getUTCMonth();
  let tick = Date.UTC(year, month, CRON_DAY_OF_MONTH, CRON_HOUR_UTC);
  if (tick < fromMs) {
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
    tick = Date.UTC(year, month, CRON_DAY_OF_MONTH, CRON_HOUR_UTC);
  }
  return tick;
}

/**
 * When the next digest would go out, whether or not sending is on: the first
 * tick after a month has passed since the last send, and never in the past.
 */
export function nextScheduledSend(lastSentAtMs: number | null, nowMs: number): number {
  const earliest = lastSentAtMs === null ? nowMs : lastSentAtMs + DIGEST_INTERVAL_MS - DIGEST_SLACK_MS;
  return nextCronTick(Math.max(earliest, nowMs));
}
