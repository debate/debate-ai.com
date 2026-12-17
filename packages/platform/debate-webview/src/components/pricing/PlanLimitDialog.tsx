"use client"

import { useEffect, useState } from "react"
import type { DailyMetric } from "../../lib/stripe/limits"
import { subscribeToPlanLimits, watchPlanLimits } from "../../lib/stripe/plan-limit"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../../ui/primitives/dialog"
import { PricingPlans, type SubscriptionInfo } from "./PricingPlans"
import { OwnAiKeyForm } from "../settings/sections/OwnAiKeySection"

const METRIC_NAMES: Record<DailyMetric, string> = {
  llmRequests: "AI requests",
  cardAiAnalyses: "card AI analyses",
  cardSearches: "card searches",
}

/**
 * Modal shown when a metered API route refuses a use for hitting the plan's
 * daily limit (see `lib/stripe/plan-limit.ts`). Fetches
 * `/api/stripe/subscription` at that moment so the cards show the caller's
 * current plan, today's usage and account-tagged Payment Links. Mounted once
 * by `AppShell` next to the other pricing dialogs — overlays the main page
 * rather than replacing the content column.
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
  const open = !!metric && !!info && info.plans.length > 0
  const usage = info?.usage

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) dismiss()
      }}
    >
      {open && metric && info ? (
        <DialogContent data-plan-limit-panel className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>You&apos;ve reached today&apos;s {METRIC_NAMES[metric]} limit</DialogTitle>
            <DialogDescription>
              Limits reset at midnight UTC. Upgrade for a higher daily limit and keep researching.
              {usage && (
                <>
                  {" "}
                  Today: {usage.llmRequests} AI requests · {usage.cardAiAnalyses} card AI analyses ·{" "}
                  {usage.cardSearches} card searches.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          {metric !== "cardSearches" && (
            <div className="rounded-lg border border-border bg-background p-4">
              <p className="mb-2 text-sm font-semibold text-foreground">Or use your own AI key, with your own limit</p>
              <OwnAiKeyForm onSaved={dismiss} />
            </div>
          )}
          <PricingPlans info={info} />
        </DialogContent>
      ) : null}
    </Dialog>
  )
}
