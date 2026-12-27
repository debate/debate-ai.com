"use client"

import type { DailyMetric } from "../../lib/stripe/limits"
import { limitsFor } from "../../lib/stripe/limits"
import { useSubscriptionInfo } from "../../lib/stripe/subscription-info"
import { SubscriptionLoadFailed } from "./SubscriptionLoadFailed"

const METRIC_LABELS: Record<DailyMetric, string> = {
  llmRequests: "AI requests",
  cardAiAnalyses: "card AI analyses",
  cardSearches: "card searches",
}

const METRIC_LIMIT_KEYS: Record<DailyMetric, keyof ReturnType<typeof limitsFor>> = {
  llmRequests: "llmRequestsPerDay",
  cardAiAnalyses: "cardAiAnalysesPerDay",
  cardSearches: "cardSearchesPerDay",
}

/** Today's usage against the caller's plan, or a "couldn't load" line with Try again. */
export function UsageMeter() {
  const { info, failed, retry } = useSubscriptionInfo(true)

  if (failed) return <SubscriptionLoadFailed what="today's usage" onRetry={retry} />
  if (!info) return null

  const limits = limitsFor(info.tier ?? "free")
  const usage = info.usage ?? { llmRequests: 0, cardAiAnalyses: 0, cardSearches: 0 }

  return (
    <div className="space-y-3">
      {(["llmRequests", "cardAiAnalyses", "cardSearches"] as DailyMetric[]).map((metric) => {
        const limit = limits[METRIC_LIMIT_KEYS[metric]]
        const used = usage[metric]
        const unlimited = limit === null
        const pct = unlimited ? 0 : Math.min(100, (used / limit) * 100)
        return (
          <div key={metric} className="space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">{METRIC_LABELS[metric]}</span>
              <span className="text-foreground">
                {used.toLocaleString()}{unlimited ? "" : ` / ${limit.toLocaleString()}`}
              </span>
            </div>
            <div className="w-full bg-muted rounded-full h-2">
              <div className="bg-primary h-2 rounded-full transition-all duration-300" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}
