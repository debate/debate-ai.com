/**
 * @fileoverview Client helpers for signup onboarding APIs.
 *
 * @module lib/onboarding/api
 */

import {
  ONBOARDING_REFERRAL_REWARD_DISPLAY,
  TEAMMATE_INVITE_MAX,
  TEAMMATE_SIGNUP_XP,
  TEAMMATE_SIGNUP_XP_MAX,
} from "./constants"

export interface SchoolSearchHit {
  name: string
  source: "academic" | "debate"
  level?: "college" | "high-school" | null
  state?: string | null
}

export async function searchOnboardingSchools(
  query: string,
  limit = 12,
): Promise<SchoolSearchHit[]> {
  const q = query.trim()
  if (!q) return []
  const params = new URLSearchParams({ q, limit: String(limit) })
  const res = await fetch(`/api/schools/search?${params}`, { credentials: "same-origin" })
  if (!res.ok) return []
  const body = (await res.json()) as { results?: SchoolSearchHit[] }
  return Array.isArray(body.results) ? body.results : []
}

export async function saveOnboardingSchoolOrTeam(name: string): Promise<boolean> {
  const res = await fetch("/api/onboarding/school-team", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  })
  return res.ok
}

export interface TeammateInviteResponse {
  created: string[]
  alreadyInvited: string[]
  emailed: string[]
  skipped: string[]
  remainingSlots: number
  rewards: {
    referralDisplay: number
    teammateSignupXp: number
    teammateSignupXpMax: number
    inviteMax: number
  }
}

export async function sendTeammateInvites(
  emails: string[],
  schoolOrTeamName: string,
): Promise<TeammateInviteResponse | null> {
  const res = await fetch("/api/onboarding/teammate-invites", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ emails, schoolOrTeamName }),
  })
  if (!res.ok) return null
  return (await res.json()) as TeammateInviteResponse
}

export async function acceptPendingTeammateInvites(): Promise<{ accepted: number; rewarded: number } | null> {
  const res = await fetch("/api/onboarding/accept-invite", {
    method: "POST",
    credentials: "same-origin",
  })
  if (!res.ok) return null
  return (await res.json()) as { accepted: number; rewarded: number }
}

/** Reward blurb shown on the invite step. */
export function onboardingRewardCopy(
  referral = ONBOARDING_REFERRAL_REWARD_DISPLAY,
  xp = TEAMMATE_SIGNUP_XP,
  xpMax = TEAMMATE_SIGNUP_XP_MAX,
  inviteMax = TEAMMATE_INVITE_MAX,
): string {
  return `You'll earn $${referral} for referrals, and get +${xp} XP for each teammate who signs up (up to ${xpMax}). Invite up to ${inviteMax} teammates.`
}
