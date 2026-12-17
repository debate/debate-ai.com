/**
 * @fileoverview Fixed amounts and caps for the Give $5 / Get $5 referral
 * program.
 *
 * Both sides credit the file-market wallet (`wallets.balance_cents`) in whole
 * US cents, matching top-ups and purchases. Credits are awarded when the
 * referred friend claims a referral code at signup — not after a Pro charge.
 *
 * @module lib/referrals/constants
 */

/** Credits the referrer earns when a referred friend signs up with their code. */
export const REFERRAL_REWARD_CENTS = 500;

/** Welcome bonus the referred friend gets when they claim the code at signup. */
export const REFERRAL_WELCOME_CENTS = 500;

/** Whole-dollar forms of the wallet credits (for copy and settings labels). */
export const REFERRAL_REWARD_DOLLARS = REFERRAL_REWARD_CENTS / 100;
export const REFERRAL_WELCOME_DOLLARS = REFERRAL_WELCOME_CENTS / 100;

/** Length of a newly minted shareable referral code. */
export const REFERRAL_CODE_LENGTH = 8;

/** Max successful referral rewards one referrer can earn (friends who signed up). */
export const REFERRAL_MAX_REWARDS_PER_REFERRER = 10;

/**
 * Cap on total referral credits distributed in a calendar month (UTC), across
 * all `referral_reward` + `referral_welcome` ledger rows ($150 — scaled with
 * the $5 / $5 amounts from the prior $1,500 cap on $50 / $50).
 */
export const REFERRAL_MONTHLY_DISTRIBUTION_CAP_CENTS = 15_000;

/** Cents one successful redeem distributes (referrer reward + friend welcome). */
export const REFERRAL_DISTRIBUTION_PER_SUCCESS_CENTS =
  REFERRAL_REWARD_CENTS + REFERRAL_WELCOME_CENTS;
