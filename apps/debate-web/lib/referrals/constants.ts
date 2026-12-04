/**
 * @fileoverview Fixed amounts and caps for the Give $10 / Get $10 referral
 * program.
 *
 * Both sides credit the file-market wallet (`wallets.balance_cents`) in whole
 * US cents, matching top-ups and purchases. Credits are awarded only after the
 * referred friend's card is charged past any trial — never while `trialing`.
 *
 * @module lib/referrals/constants
 */

/** Credits the referrer earns when a referred friend's first Pro charge succeeds. */
export const REFERRAL_REWARD_CENTS = 1000;

/** Welcome bonus the referred friend gets on that same first successful charge. */
export const REFERRAL_WELCOME_CENTS = 1000;

/** Length of a newly minted shareable referral code. */
export const REFERRAL_CODE_LENGTH = 8;

/** Max successful referral rewards one referrer can earn (friends past trial). */
export const REFERRAL_MAX_REWARDS_PER_REFERRER = 5;

/**
 * Cap on total referral credits distributed in a calendar month (UTC), across
 * all `referral_reward` + `referral_welcome` ledger rows ($300).
 */
export const REFERRAL_MONTHLY_DISTRIBUTION_CAP_CENTS = 30_000;

/** Cents one successful redeem distributes (referrer reward + friend welcome). */
export const REFERRAL_DISTRIBUTION_PER_SUCCESS_CENTS =
  REFERRAL_REWARD_CENTS + REFERRAL_WELCOME_CENTS;
