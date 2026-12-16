"use client"

/**
 * Mounts non-critical shell chrome after the first paint / idle callback.
 *
 * Analytics, referral claimers and the DM dock are not what the reader opened
 * the app for. On older phones those modules compete with the route chunk and
 * the video list for main-thread time; waiting until idle (or a short timeout
 * fallback) keeps first contentful paint focused on the page itself.
 */

import { useEffect, useState, type ReactNode } from "react"

type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number
  cancelIdleCallback?: (handle: number) => void
}

/** How long to wait for idle before forcing the chrome on anyway. */
const IDLE_TIMEOUT_MS = 2_500

export function DeferredChrome({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const win = window as IdleWindow
    let idle = 0
    let timer = 0
    const arm = () => setReady(true)

    if (typeof win.requestIdleCallback === "function") {
      idle = win.requestIdleCallback(arm, { timeout: IDLE_TIMEOUT_MS })
    } else {
      timer = win.setTimeout(arm, 300)
    }

    return () => {
      if (idle && typeof win.cancelIdleCallback === "function") win.cancelIdleCallback(idle)
      if (timer) win.clearTimeout(timer)
    }
  }, [])

  if (!ready) return null
  return <>{children}</>
}
