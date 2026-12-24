/**
 * Daily maintenance crons, spread across the 06:00 UTC hour so they do not
 * all open D1 in the same 10-second compute window.
 *
 * `0 6 * * *` stays the YouTube new-video scan. The other daily jobs that
 * used to share that tick now have their own schedules. Must match
 * `wrangler.jsonc` `env.production.triggers.crons` and
 * `cloudflare.config.ts` mode `prod`.
 *
 * @module lib/cron/daily-schedule
 */

/** Topic Starters file index + file-stats backfill. */
export const TOPIC_STARTER_INDEX_CRON = "5 6 * * *";

/** Rankings → Schools table and Parli NPDL rankings. */
export const SCHOOL_RANKINGS_CRON = "10 6 * * *";

/** Monthly rank baselines and the weekly Elo snapshot. */
export const RANK_SNAPSHOT_CRON = "20 6 * * *";

/** School historical seasons, directory, and tournament-year strip. */
export const SCHOOL_SEASONS_CRON = "40 6 * * *";

/** Hourly warm of the public Tabroom invite / tourns / circuits cache. */
export const TABROOM_CACHE_WARM_CRON = "50 * * * *";
