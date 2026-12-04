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
            toast.success("Welcome bonus applied — $10 credits are in your wallet.")
          } else {
            // Keep invite awareness so they can upgrade later without the link.
            saveReferralInviteAwareness(code)
            toast.success("Referral saved. Subscribe to Pro to unlock your $10 welcome bonus.")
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
