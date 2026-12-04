"use client"

import { useEffect, useState } from "react"
import { XIcon } from "lucide-react"
import type { DailyMetric } from "../../lib/stripe/limits"
import { subscribeToPlanLimits, watchPlanLimits } from "../../lib/stripe/plan-limit"
import { Button } from "../../ui/primitives/button"
import { PricingPlans, type SubscriptionInfo } from "./PricingPlans"
import { OwnAiKeyForm } from "../settings/sections/OwnAiKeySection"

const METRIC_NAMES: Record<DailyMetric, string> = {
  llmRequests: "AI requests",
  cardAiAnalyses: "card AI analyses",
  cardSearches: "card searches",
}

/**
 * Inline on-page error shown when a metered API route refuses a use for
 * hitting the plan's daily limit (see `lib/stripe/plan-limit.ts`). Fetches
 * `/api/stripe/subscription` at that moment so the cards show the caller's
 * current plan, today's usage and account-tagged Payment Links. Mounted once
 * by `AppShell` in the main content column — not a modal, so it does not
 * auto-pop over the page.
 */
export function PlanLimitDialog() {
  const [metric, setMetric] = useState<DailyMetric | null>(null)
  const [info, setInfo] = useState<SubscriptionInfo | null>(null)

  useEffect(() => {
    const unwatch = watchPlanLimits()
    const unsubscribe = subscribeToPlanLimits(setMetric)
    return () => {
      unsubscribe()
      unwatch()
    }
  }, [])

  useEffect(() => {
    if (!metric) return
    let cancelled = false
    fetch("/api/stripe/subscription")
      .then((res) => (res.ok ? (res.json() as Promise<SubscriptionInfo>) : null))
      .then((data) => {
        if (!cancelled) setInfo(data)
      })
      .catch(() => {
        if (!cancelled) setInfo(null)
      })
    return () => {
      cancelled = true
    }
  }, [metric])

  const dismiss = () => {
    setMetric(null)
    setInfo(null)
  }

  // Nothing to sell without the plans, so a failed fetch leaves the caller's
  // own 429 message as the only signal.
  if (!metric || !info || info.plans.length === 0) return null

  const usage = info.usage
  return (
    <section
      role="alert"
      data-plan-limit-panel
      aria-labelledby="plan-limit-title"
      className="relative mx-auto my-3 w-full max-w-5xl rounded-lg border border-destructive/30 bg-destructive/5 p-4 sm:p-6"
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="absolute top-3 right-3"
        onClick={dismiss}
        aria-label="Dismiss"
      >
        <XIcon />
        <span className="sr-only">Dismiss</span>
      </Button>
      <div className="pr-10 text-center sm:text-left">
        <h2 id="plan-limit-title" className="text-xl font-semibold text-foreground sm:text-2xl">
          You&apos;ve reached today&apos;s {METRIC_NAMES[metric]} limit
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Limits reset at midnight UTC. Upgrade for a higher daily limit and keep researching.
          {usage && (
            <>
              {" "}
              Today: {usage.llmRequests} AI requests · {usage.cardAiAnalyses} card AI analyses ·{" "}
              {usage.cardSearches} card searches.
            </>
          )}
        </p>
      </div>
      {metric !== "cardSearches" && (
        <div className="mt-4 rounded-lg border border-border bg-background p-4">
          <p className="mb-2 text-sm font-semibold text-foreground">Or use your own AI key, with your own limit</p>
          <OwnAiKeyForm onSaved={dismiss} />
        </div>
      )}
      <div className="mt-4">
        <PricingPlans info={info} />
      </div>
    </section>
  )
}
