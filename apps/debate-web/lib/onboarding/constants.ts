/**
 * @fileoverview Signup onboarding reward amounts and caps.
 *
 * Teammate-invite XP is wired through `debater_xp_grants` (+100 XP per
 * invitee who signs up, capped at 10). The "earn 50 for referrals" figure
 * shown in onboarding copy is **not** wired to the wallet referral ledger —
 * that program remains Give $10 / Get $10 (`lib/referrals`). See
 * `ONBOARDING_REFERRAL_REWARD_DISPLAY`.
 *
 * @module lib/onboarding/constants
 */

/** Max teammate invite emails one account may send from signup onboarding. */
export const TEAMMATE_INVITE_MAX = 10;

/** Debater Level XP granted to the inviter when an invited teammate signs up. */
export const TEAMMATE_SIGNUP_XP = 100;

/** Max successful teammate-signup XP rewards one inviter can earn. */
export const TEAMMATE_SIGNUP_XP_MAX = 10;

/**
 * Onboarding copy amount for "earn 50 for referrals".
 *
 * Stub: the live subscription referral program credits wallets $10 / $10
 * (`REFERRAL_REWARD_CENTS` in `@debate-ai/webview/lib/referrals/constants`).
 * Do not treat this as a wallet or XP amount until product wires it.
 */
export const ONBOARDING_REFERRAL_REWARD_DISPLAY = 50;

/** `debater_xp_grants.source` for teammate-invite rewards. */
export const TEAMMATE_INVITE_SOURCE = "teammate_invite";

/** Debater Level activity kind recorded when claiming a teammate-signup grant. */
export const TEAMMATE_SIGNUP_ACTIVITY_KIND = "teammate_signup";
