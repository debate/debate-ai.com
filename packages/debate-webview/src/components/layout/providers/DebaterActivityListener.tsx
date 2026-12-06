"use client"

/**
 * @fileoverview Turns every `DEBATER_ACTIVITY_EVENT` dispatched in this
 * document (a quick card saved, a practice round judged, a drill marked
 * practiced, a video watched past 20%) into Debater Level XP, shows a global
 * +XP toast, and claims pending wiki-partner grants for the signed-in user.
 * Renders nothing. Mounted once per document by `AppShell`.
 */

import { useEffect } from "react"
import {
  installDebaterActivityListener,
  installDebaterXpNotifications,
  setDebaterXpToast,
} from "@debate-ai/community"
import { toast } from "sonner"

export function DebaterActivityListener() {
  useEffect(() => {
    setDebaterXpToast((message) => {
      toast.success(message)
    })
    const stopActivity = installDebaterActivityListener()
    const stopNotifications = installDebaterXpNotifications()
    return () => {
      stopActivity()
      stopNotifications()
      setDebaterXpToast(null)
    }
  }, [])
  return null
}
