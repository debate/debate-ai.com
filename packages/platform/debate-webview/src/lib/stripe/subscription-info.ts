"use client"

import { useCallback, useEffect, useState } from "react"
import type { SubscriptionInfo } from "../../components/pricing/PricingPlans"

/** Longest wait before the one automatic retry of a busy answer. */
const MAX_BUSY_WAIT_MS = 5_000

/**
 * Reads the caller's plan, usage and checkout links from
 * `/api/stripe/subscription`. A `503` (the server is briefly busy) is asked
 * once more after its `Retry-After`. Resolves `null` when it couldn't be read,
 * which is never the same as being on the free plan.
 */
export async function loadSubscriptionInfo(): Promise<SubscriptionInfo | null> {
  try {
    let res = await fetch("/api/stripe/subscription")
    if (res.status === 503) {
      const seconds = Number(res.headers.get("Retry-After") ?? 1)
      const wait = Number.isFinite(seconds) ? Math.max(0, seconds * 1000) : MAX_BUSY_WAIT_MS
      await new Promise((resolve) => setTimeout(resolve, Math.min(wait, MAX_BUSY_WAIT_MS)))
      res = await fetch("/api/stripe/subscription")
    }
    return res.ok ? ((await res.json()) as SubscriptionInfo) : null
  } catch {
    return null
  }
}

interface LoadState {
  info: SubscriptionInfo | null
  failed: boolean
}
const LOADING: LoadState = { info: null, failed: false }

/**
 * {@link loadSubscriptionInfo} for a component: loads each time `trigger`
 * becomes a new truthy value (a dialog opening), and again on `retry`. `info`
 * is `null` while loading and after a failure; `failed` tells the two apart.
 */
export function useSubscriptionInfo(trigger: unknown): LoadState & { retry: () => void } {
  const [state, setState] = useState(LOADING)
  const [attempt, setAttempt] = useState(0)
  const [lastTrigger, setLastTrigger] = useState(trigger)

  // Reset while rendering, not in the effect: a reopened dialog would
  // otherwise render once with the previous opening's plan or failure.
  if (trigger !== lastTrigger) {
    setLastTrigger(trigger)
    if (trigger) setState(LOADING)
  }

  useEffect(() => {
    if (!trigger) return
    let cancelled = false
    void loadSubscriptionInfo().then((info) => {
      if (!cancelled) setState({ info, failed: !info })
    })
    return () => {
      cancelled = true
    }
  }, [trigger, attempt])

  const retry = useCallback(() => {
    setState(LOADING)
    setAttempt((n) => n + 1)
  }, [])
  return { ...state, retry }
}
