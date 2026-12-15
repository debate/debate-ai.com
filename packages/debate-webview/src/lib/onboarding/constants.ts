/**
 * @fileoverview Client-side copy constants for signup onboarding rewards.
 *
 * Referral dollars come from the live Give $50 / Get $50 wallet program
 * (`lib/referrals/constants`). Teammate-signup XP (+100, up to 10) is awarded
 * server-side via `debater_xp_grants`.
 *
 * @module lib/onboarding/constants
 */

import { REFERRAL_REWARD_DOLLARS } from "../referrals/constants"

/** Onboarding copy: earn this many dollars for successful referrals. */
export const ONBOARDING_REFERRAL_REWARD_DISPLAY = REFERRAL_REWARD_DOLLARS;

/** XP the inviter earns when an invited teammate signs up. */
export const TEAMMATE_SIGNUP_XP = 100;

/** Cap on teammate-signup XP rewards per inviter. */
export const TEAMMATE_SIGNUP_XP_MAX = 10;

/** Max teammate emails from the onboarding invite step. */
export const TEAMMATE_INVITE_MAX = 10;

/** `debater_xp_grants.source` for teammate-invite rewards. */
export const TEAMMATE_INVITE_SOURCE = "teammate_invite";

/** Debater Level activity kind recorded when claiming a teammate-signup grant. */
export const TEAMMATE_SIGNUP_ACTIVITY_KIND = "teammate_signup";

