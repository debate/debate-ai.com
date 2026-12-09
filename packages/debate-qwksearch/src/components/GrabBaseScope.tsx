"use client"

import { useLayoutEffect, useState, type ReactNode } from "react"
import { QWKSEARCH_API_BASE } from "./base-url"

/**
 * Scopes grab-url's page-wide default base URL to the qwksearch embed.
 *
 * research-agent-ui's grab-url calls (`agent/providers`, `agent/voice`,
 * `agent/transcript`, chat titles, suggestions, `doc/article`) resolve
 * against `window.grab.defaults.baseURL`, which defaults to same-origin
 * `/api/` — routes this app does not own for research. The embed points
 * grab at `/api/qwksearch/api/` (proxied to qwksearch.com) so Research
 * Agents works from `d.ebate.app` without a CORS preflight. `grab.defaults`
 * is a page-wide singleton shared with debate's own packages (e.g. the
 * video library's `/api/videos` fetch), so the qwksearch base URL must be
 * applied only while the embed is mounted and undone on unmount.
 *
 * The embed also raises grab-url's request timeout to
 * {@link QWKSEARCH_GRAB_TIMEOUT_S}: research agent / voice / article calls
 * routinely need more than a short host-page default (often 5s), and
 * grab-url already retries on error within that window.
 *
 * Children are withheld until the default is applied: child effects run
 * before this component's own effect would, so rendering them immediately
 * could let an early mount-time `grab()` (e.g. the providers fetch in
 * chatConfig) race ahead and resolve against the wrong origin.
 */

/** Seconds grab-url waits for each qwksearch.com call while the embed is up. */
export const QWKSEARCH_GRAB_TIMEOUT_S = 45

export function GrabBaseScope({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)

  useLayoutEffect(() => {
    const win = window as unknown as {
      grab?: { defaults?: Record<string, unknown> }
    }
    win.grab = win.grab || {}
    const previousDefaults = win.grab.defaults
    win.grab.defaults = {
      ...previousDefaults,
      baseURL: QWKSEARCH_API_BASE,
      timeout: QWKSEARCH_GRAB_TIMEOUT_S,
    }
    setReady(true)
    return () => {
      if (win.grab) win.grab.defaults = previousDefaults ?? {}
    }
  }, [])

  return ready ? <>{children}</> : null
}
