/**
 * @fileoverview Fixed amounts and caps for the Give $50 / Get $50 referral
 * program.
 *
 * Both sides credit the file-market wallet (`wallets.balance_cents`) in whole
 * US cents, matching top-ups and purchases. Credits are awarded only after the
 * referred friend's card is charged past any trial — never while `trialing`.
 *
 * @module lib/referrals/constants
 */

/** Credits the referrer earns when a referred friend's first Pro charge succeeds. */
export const REFERRAL_REWARD_CENTS = 5000;

/** Welcome bonus the referred friend gets on that same first successful charge. */
export const REFERRAL_WELCOME_CENTS = 5000;

/** Whole-dollar forms of the wallet credits (for copy and settings labels). */
export const REFERRAL_REWARD_DOLLARS = REFERRAL_REWARD_CENTS / 100;
export const REFERRAL_WELCOME_DOLLARS = REFERRAL_WELCOME_CENTS / 100;

/** Length of a newly minted shareable referral code. */
export const REFERRAL_CODE_LENGTH = 8;

/** Max successful referral rewards one referrer can earn (friends past trial). */
export const REFERRAL_MAX_REWARDS_PER_REFERRER = 5;

/**
 * Cap on total referral credits distributed in a calendar month (UTC), across
 * all `referral_reward` + `referral_welcome` ledger rows ($1,500 — scaled with
 * the $50 / $50 amounts from the prior $300 cap on $10 / $10).
 */
export const REFERRAL_MONTHLY_DISTRIBUTION_CAP_CENTS = 150_000;

/** Cents one successful redeem distributes (referrer reward + friend welcome). */
export const REFERRAL_DISTRIBUTION_PER_SUCCESS_CENTS =
  REFERRAL_REWARD_CENTS + REFERRAL_WELCOME_CENTS;
