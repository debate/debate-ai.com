/**
 * @fileoverview Client-side copy constants for signup onboarding rewards.
 *
 * Teammate-signup XP (+100, up to 10) is awarded server-side via
 * `debater_xp_grants`. The "earn 50 for referrals" figure is display-only
 * until product wires it; wallet referrals remain Give $10 / Get $10.
 *
 * @module lib/onboarding/constants
 */

/** Onboarding copy: "earn 50 for referrals" (not yet a ledger amount). */
export const ONBOARDING_REFERRAL_REWARD_DISPLAY = 50;

/** XP the inviter earns when an invited teammate signs up. */
export const TEAMMATE_SIGNUP_XP = 100;

/** Cap on teammate-signup XP rewards per inviter. */
export const TEAMMATE_SIGNUP_XP_MAX = 10;

/** Max teammate emails from the onboarding invite step. */
export const TEAMMATE_INVITE_MAX = 10;
