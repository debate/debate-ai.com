/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const openSubscriptionDialog = vi.hoisted(() => vi.fn())

vi.mock("../../../src/lib/stripe/subscription-dialog", () => ({
  openSubscriptionDialog,
}))

import { ReferralInviteDialog } from "../../../src/components/referrals/ReferralInviteDialog"
import {
  clearPendingReferralCode,
  clearReferralInviteAwareness,
  markReferralInviteModalShown,
  savePendingReferralCode,
  wasReferralInviteModalShown,
} from "../../../src/lib/referrals/pending-code"
import { act } from "react"
import { bodyText, cleanup, click, flush, installDomShims, mount } from "../../helpers/dom"

beforeAll(() => installDomShims())

beforeEach(() => {
  openSubscriptionDialog.mockClear()
  clearPendingReferralCode()
  clearReferralInviteAwareness()
  window.history.replaceState({}, "", "/")
})

afterEach(() => {
  cleanup()
  clearPendingReferralCode()
  clearReferralInviteAwareness()
})

describe("ReferralInviteDialog", () => {
  it("opens when the URL carries a referral code", async () => {
    window.history.replaceState({}, "", "/?ref=give10me")
    mount(<ReferralInviteDialog />)
    await flush()
    expect(document.querySelector("[role=dialog]")).not.toBeNull()
    expect(bodyText()).toContain("You've been invited")
    expect(bodyText()).toContain("Sign in to claim $5")
    expect(bodyText()).toContain("upgrade to Pro anytime")
    expect(bodyText()).toContain("GIVE10ME")
    expect(wasReferralInviteModalShown("GIVE10ME")).toBe(true)
  })

  it("does not reopen after the invite modal was already shown for that code", async () => {
    savePendingReferralCode("give10me")
    markReferralInviteModalShown("give10me")
    mount(<ReferralInviteDialog />)
    await flush()
    expect(document.querySelector("[role=dialog]")).toBeNull()
  })

  it("lets the reader dismiss without forcing subscribe", async () => {
    window.history.replaceState({}, "", "/?ref=friend01")
    mount(<ReferralInviteDialog />)
    await flush()
    const later = [...document.querySelectorAll("button")].find((b) => b.textContent === "Maybe later")!
    await act(async () => {
      click(later)
    })
    await flush()
    expect(openSubscriptionDialog).not.toHaveBeenCalled()
  })

  it("opens the subscription dialog from Upgrade to Pro", async () => {
    window.history.replaceState({}, "", "/invite/friend01")
    mount(<ReferralInviteDialog />)
    await flush()
    const upgrade = [...document.querySelectorAll("button")].find((b) => b.textContent === "Upgrade to Pro")!
    await act(async () => {
      click(upgrade)
    })
    await flush()
    expect(openSubscriptionDialog).toHaveBeenCalledTimes(1)
  })
})
