"use client"

import { useEffect, useState } from "react"
import { useSession } from "../hooks/useSession"

export interface StaffAccess {
  canEditContent: boolean
  isAdmin: boolean
}

const NO_ACCESS: StaffAccess = { canEditContent: false, isAdmin: false }

// Deduplicates simultaneous `/api/admin/me` calls when both the app dock and
// sidebar account menu mount together, without caching stale roles across
// sign-outs or tests.
const inflightByUser = new Map<string, Promise<StaffAccess>>()

async function fetchStaffAccess(): Promise<StaffAccess> {
  try {
    const res = await fetch("/api/admin/me", { credentials: "include" })
    if (!res.ok) return NO_ACCESS
    const body = (await res.json()) as { canEditContent?: boolean; isAdmin?: boolean } | null
    return { canEditContent: !!body?.canEditContent, isAdmin: !!body?.isAdmin }
  } catch {
    return NO_ACCESS
  }
}

function loadStaffAccess(userKey: string): Promise<StaffAccess> {
  const existing = inflightByUser.get(userKey)
  if (existing) return existing
  const promise = fetchStaffAccess().finally(() => {
    inflightByUser.delete(userKey)
  })
  inflightByUser.set(userKey, promise)
  return promise
}

/**
 * Whether the signed-in viewer is staff (admin or moderator), asked of
 * `/api/admin/me` so menus stay cacheable and only show the Admin row to
 * people who can open `/admin`. Every admin API re-checks the role itself.
 */
export function useStaffAccess(): StaffAccess {
  const { user, isAuthenticated } = useSession()
  const [access, setAccess] = useState<StaffAccess>(NO_ACCESS)

  useEffect(() => {
    if (!isAuthenticated) {
      setAccess(NO_ACCESS)
      return
    }
    let cancelled = false
    loadStaffAccess(user?.id ?? "__authenticated__").then((next) => {
      if (!cancelled) setAccess(next)
    })
    return () => {
      cancelled = true
    }
  }, [isAuthenticated, user?.id])

  return access
}
