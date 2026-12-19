/**
 * @fileoverview Hourly cron that watches published tournament pairings for
 * every account with a registered team name (`watchPairingInvites`).
 *
 * `wrangler.jsonc` schedules {@link PAIRING_INVITE_CRON}; the `scheduled`
 * export in `worker/index.ts` routes it here.
 */

import { watchPairingInvites } from "./watch";

/** Every hour at :20, off the other hourly crons. Must match wrangler.jsonc's `triggers.crons`. */
export const PAIRING_INVITE_CRON = "20 * * * *";

export async function runHourlyPairingInvites(): Promise<void> {
  const result = await watchPairingInvites();
  if (result.pairingsInvited > 0) {
    console.log(
      `[pairing-invites] ${result.pairingsInvited} pairing(s), ${result.participantsInvited} participant(s), ${result.emailed} email(s)`,
    );
  }
}
