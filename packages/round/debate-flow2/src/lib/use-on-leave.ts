/**
 * @fileoverview Runs a last save when the judge may be leaving the page.
 *
 * @module debate-flow2/lib/use-on-leave
 */

import { useEffect, useRef } from "react"

/**
 * Calls `onLeave` when the page is hidden (another tab, a phone's home screen),
 * when it closes, and when the component unmounts (a link to another page). It
 * can run more than once, and the page may well carry on afterwards.
 *
 * The account sync looks for changes on `visibilitychange` (on `document`) and
 * `pagehide`, so the save has to come first. A capturing listener on `window`
 * is early enough for the first. For the second, Chrome runs `window`'s own
 * listeners in the order they were added, capturing or not, so `beforeunload`
 * is used, which comes before it; `pagehide` covers browsers that skip that.
 */
export function useOnLeave(onLeave: () => void): void {
  const latest = useRef(onLeave)
  useEffect(() => {
    latest.current = onLeave
  })
  useEffect(() => {
    const leave = () => latest.current()
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") leave()
    }
    window.addEventListener("visibilitychange", onVisibilityChange, true)
    window.addEventListener("beforeunload", leave)
    window.addEventListener("pagehide", leave)
    return () => {
      window.removeEventListener("visibilitychange", onVisibilityChange, true)
      window.removeEventListener("beforeunload", leave)
      window.removeEventListener("pagehide", leave)
      leave()
    }
  }, [])
}
