"use client"

/**
 * Mounts the Facebook-style mini chat dock once in the app shell, wired to
 * the signed-in session. Contacts open a window via `openDirectMessage`.
 */

import { DirectMessageDock } from "@debate-ai/team-collaboration"
import { useSession } from "../../lib/hooks/useSession"

export function DirectMessageDockHost() {
  const { isAuthenticated, user } = useSession()
  return <DirectMessageDock enabled={isAuthenticated} meId={user?.id ?? null} />
}
