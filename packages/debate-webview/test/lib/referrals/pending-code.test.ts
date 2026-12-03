import { afterEach, describe, expect, it } from "vitest"
import {
  captureReferralCodeFromLocation,
  clearPendingReferralCode,
  normalizeReferralCode,
  readPendingReferralCode,
  savePendingReferralCode,
} from "../../../src/lib/referrals/pending-code"

afterEach(() => {
  clearPendingReferralCode()
})

describe("pending referral code", () => {
  it("normalizes and stores a query ref", () => {
    expect(normalizeReferralCode(" ab-cd12 ")).toBe("ABCD12")
    expect(captureReferralCodeFromLocation("?ref=give10me", "/research")).toBe("GIVE10ME")
    expect(readPendingReferralCode()).toBe("GIVE10ME")
  })

  it("reads /invite/:code paths", () => {
    expect(captureReferralCodeFromLocation("", "/invite/hello99")).toBe("HELLO99")
    expect(readPendingReferralCode()).toBe("HELLO99")
  })

  it("ignores short codes", () => {
    savePendingReferralCode("ab")
    expect(readPendingReferralCode()).toBeNull()
  })
})
