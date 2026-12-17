"use client"

/**
 * @fileoverview Accepts pending teammate invites when a signed-in (non-guest)
 * user lands with a matching email. Creates +100 XP grants for inviters.
 * Mounted once by `AppShell`, next to `ReferralClaimer`.
 */

import { useEffect, useRef } from "react"

import { useSession } from "../../lib/hooks/useSession"
import { acceptPendingTeammateInvites } from "../../lib/onboarding/api"

function isAnonymousUser(user: { isAnonymous?: boolean | null } | null): boolean {
  return !!user?.isAnonymous
}

export function TeammateInviteClaimer() {
  const { user, isAuthenticated, isLoading } = useSession()
  const ran = useRef(false)

  useEffect(() => {
    if (isLoading || !isAuthenticated || isAnonymousUser(user)) return
    if (ran.current) return
    ran.current = true
    void acceptPendingTeammateInvites().catch(() => {
      ran.current = false
    })
  }, [isAuthenticated, isLoading, user])

  return null
}

export default TeammateInviteClaimer
