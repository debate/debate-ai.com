/**
 * @fileoverview Fixed amounts for the Give $10 / Get $10 referral program.
 *
 * Both sides credit the file-market wallet (`wallets.balance_cents`) in whole
 * US cents, matching top-ups and purchases.
 *
 * @module lib/referrals/constants
 */

/** Credits the referrer earns when a referred friend activates Pro/subscribed. */
export const REFERRAL_REWARD_CENTS = 1000;

/** Welcome bonus the referred friend gets on that same Pro activation. */
export const REFERRAL_WELCOME_CENTS = 1000;

/** Length of a newly minted shareable referral code. */
export const REFERRAL_CODE_LENGTH = 8;
