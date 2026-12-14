/**
 * @fileoverview Signup onboarding reward amounts and caps.
 *
 * Teammate-invite XP is wired through `debater_xp_grants` (+100 XP per
 * invitee who signs up, capped at 10). Referral dollars match the live
 * Give $50 / Get $50 wallet program (`lib/referrals/constants`).
 *
 * @module lib/onboarding/constants
 */

import { REFERRAL_REWARD_DOLLARS } from "@/lib/referrals/constants";

/** Max teammate invite emails one account may send from signup onboarding. */
export const TEAMMATE_INVITE_MAX = 10;

/** Debater Level XP granted to the inviter when an invited teammate signs up. */
export const TEAMMATE_SIGNUP_XP = 100;

/** Max successful teammate-signup XP rewards one inviter can earn. */
export const TEAMMATE_SIGNUP_XP_MAX = 10;

/** Onboarding / invite-email copy: dollars earned for successful referrals. */
export const ONBOARDING_REFERRAL_REWARD_DISPLAY = REFERRAL_REWARD_DOLLARS;

/** `debater_xp_grants.source` for teammate-invite rewards. */
export const TEAMMATE_INVITE_SOURCE = "teammate_invite";

/** Debater Level activity kind recorded when claiming a teammate-signup grant. */
export const TEAMMATE_SIGNUP_ACTIVITY_KIND = "teammate_signup";
