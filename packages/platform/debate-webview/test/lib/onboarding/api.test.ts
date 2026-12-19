import { describe, expect, it } from "vite-plus/test"
import { onboardingRewardCopy } from "../../../src/lib/onboarding/api"
import {
  ONBOARDING_REFERRAL_REWARD_DISPLAY,
  TEAMMATE_INVITE_MAX,
  TEAMMATE_SIGNUP_XP,
  TEAMMATE_SIGNUP_XP_MAX,
} from "../../../src/lib/onboarding/constants"

describe("onboardingRewardCopy", () => {
  it("names the referral amount, +100 XP, and the caps from the product copy", () => {
    const copy = onboardingRewardCopy()
    expect(copy).toContain(`earn $${ONBOARDING_REFERRAL_REWARD_DISPLAY} for referrals`)
    expect(copy).toContain(`+${TEAMMATE_SIGNUP_XP} XP`)
    expect(copy).toContain(`up to ${TEAMMATE_SIGNUP_XP_MAX}`)
    expect(copy).toContain(`up to ${TEAMMATE_INVITE_MAX} teammates`)
  })
})
