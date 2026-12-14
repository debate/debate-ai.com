"use client"

/**
 * @fileoverview Captures `?ref=` / `/invite/:code` and claims it once the
 * reader has a real (non-guest) session. Mounted once by `AppShell`.
 */

import { useEffect, useRef } from "react"
import { toast } from "sonner"

import { useSession } from "../../lib/hooks/useSession"
import {
  captureReferralCodeFromLocation,
  clearPendingReferralCode,
  clearReferralInviteAwareness,
  readPendingReferralCode,
  saveReferralInviteAwareness,
} from "../../lib/referrals/pending-code"
import { REFERRAL_WELCOME_DOLLARS } from "../../lib/referrals/constants"

function isAnonymousUser(user: { isAnonymous?: boolean | null } | null): boolean {
  return !!user?.isAnonymous
}

export function ReferralClaimer() {
  const { user, isAuthenticated, isLoading } = useSession()
  const claimed = useRef(false)

  useEffect(() => {
    captureReferralCodeFromLocation()
  }, [])

  useEffect(() => {
    if (isLoading || !isAuthenticated || isAnonymousUser(user)) return
    if (claimed.current) return
    const code = readPendingReferralCode()
    if (!code) return
    claimed.current = true

    void fetch("/api/referrals/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as { error?: string; status?: string }
        if (res.ok) {
          clearPendingReferralCode()
          if (body.status === "rewarded") {
            clearReferralInviteAwareness()
            toast.success(
              `Welcome bonus applied — $${REFERRAL_WELCOME_DOLLARS} credits are in your wallet.`,
            )
          } else {
            toast.success(
              `Referral saved. Your $${REFERRAL_WELCOME_DOLLARS} welcome bonus unlocks after your first Pro payment (past any trial).`,
            )
          }
          return
        }
        // Already claimed / own code / unknown — drop the pending value so we
        // do not keep retrying a dead code on every page load.
        if (res.status === 400 || res.status === 404 || res.status === 409) {
          clearPendingReferralCode()
          clearReferralInviteAwareness()
        } else {
          claimed.current = false
        }
      })
      .catch(() => {
        claimed.current = false
      })
  }, [isAuthenticated, isLoading, user])

  return null
}
