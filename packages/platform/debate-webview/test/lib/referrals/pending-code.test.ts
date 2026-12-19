import { afterEach, describe, expect, it } from "vite-plus/test"
import {
  captureReferralCodeFromLocation,
  clearPendingReferralCode,
  clearReferralInviteAwareness,
  markReferralInviteModalShown,
  normalizeReferralCode,
  readPendingReferralCode,
  readReferralInviteAwareness,
  savePendingReferralCode,
  saveReferralInviteAwareness,
  wasReferralInviteModalShown,
} from "../../../src/lib/referrals/pending-code"

afterEach(() => {
  clearPendingReferralCode()
  clearReferralInviteAwareness()
})

describe("pending referral code", () => {
  it("normalizes and stores a query ref", () => {
    expect(normalizeReferralCode(" ab-cd12 ")).toBe("ABCD12")
    expect(captureReferralCodeFromLocation("?ref=give10me", "/research")).toBe("GIVE10ME")
    expect(readPendingReferralCode()).toBe("GIVE10ME")
    expect(readReferralInviteAwareness()).toBe("GIVE10ME")
  })

  it("reads /invite/:code paths", () => {
    expect(captureReferralCodeFromLocation("", "/invite/hello99")).toBe("HELLO99")
    expect(readPendingReferralCode()).toBe("HELLO99")
  })

  it("ignores short codes", () => {
    savePendingReferralCode("ab")
    expect(readPendingReferralCode()).toBeNull()
    expect(readReferralInviteAwareness()).toBeNull()
  })

  it("keeps invite awareness after the pending code is cleared", () => {
    savePendingReferralCode("friend01")
    clearPendingReferralCode()
    expect(readPendingReferralCode()).toBeNull()
    expect(readReferralInviteAwareness()).toBe("FRIEND01")
  })

  it("tracks invite modal shown per code", () => {
    saveReferralInviteAwareness("friend01")
    expect(wasReferralInviteModalShown("friend01")).toBe(false)
    markReferralInviteModalShown("friend01")
    expect(wasReferralInviteModalShown("friend01")).toBe(true)
    expect(wasReferralInviteModalShown("other999")).toBe(false)
  })

  it("tolerates missing search/pathname", () => {
    expect(captureReferralCodeFromLocation(undefined as unknown as string, undefined as unknown as string)).toBeNull()
  })
})
