"use client"

import { Bot, Rocket, Users, Zap } from "lucide-react"
import type { ComponentType } from "react"
import { describeLimits, TIER_LIMITS, type TierId } from "../../../lib/stripe/limits"
import { PLANS } from "../../../lib/stripe/plans"
import { openSubscriptionDialog } from "../../../lib/stripe/subscription-dialog"
import { Button } from "../../../ui/primitives/button"
import { UsageMeter } from "../../pricing/UsageMeter"

type PlanCard = {
  id: TierId
  name: string
  amountCents: number
  blurb: string
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>
  highlights: string[]
}

const priceLabel = (cents: number) =>
  cents === 0 ? "$0" : `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`

/** Compact plan cards for Settings → Debate Account (static limits from `limits.ts`). */
const PLAN_CARDS: readonly PlanCard[] = [
  {
    id: "free",
    name: "Free",
    amountCents: 0,
    blurb: "Try evidence search and the AI tools.",
    icon: Zap,
    highlights: describeLimits(TIER_LIMITS.free).slice(0, 3),
  },
  {
    id: "pro-vip",
    name: "Pro VIP",
    amountCents: PLANS.find((plan) => plan.id === "pro-vip")!.amount,
    blurb: "Daily research and prep headroom.",
    icon: Rocket,
    highlights: describeLimits(TIER_LIMITS["pro-vip"]).slice(0, 3),
  },
  {
    id: "research-team",
    name: "Research Team",
    amountCents: PLANS.find((plan) => plan.id === "research-team")!.amount,
    blurb: "Coach a squad with higher AI limits.",
    icon: Users,
    // AI headroom plus the coaching lines from `describeLimits` (team lines
    // start after the four shared usage rows).
    highlights: (() => {
      const lines = describeLimits(TIER_LIMITS["research-team"])
      return [lines[0], lines[2], ...lines.slice(4)]
    })(),
  },
]

/**
 * Subscription / upgrade block for Settings → Debate Account: plan overview,
 * AI request limits, today's usage, and the upgrade CTA that opens
 * `SubscriptionDialog`. Mounted mid-page in that tab (after API & MCP, before
 * Your AI key) so the "key below" copy stays accurate.
 */
export function SubscriptionSection() {
  return (
    <div data-testid="SubscriptionSection" className="space-y-4 text-sm">
      <p style={{ margin: 0, fontSize: 13, opacity: 0.75 }}>
        Debate AI meters shared AI usage per account each day (UTC). Higher plans raise AI requests, card AI analyses,
        and card searches; Research Team also unlocks coach roster tools.
      </p>

      <div>
        <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
          <Bot className="size-4" aria-hidden />
          Plans &amp; AI request limits
        </h4>
        <div className="grid gap-3 sm:grid-cols-3">
          {PLAN_CARDS.map((plan) => {
            const Icon = plan.icon
            return (
              <div
                key={plan.id}
                data-plan={plan.id}
                className="rounded-lg border border-border bg-card text-card-foreground p-3 flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="bg-muted flex size-8 items-center justify-center rounded-full">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <p className="text-right leading-tight">
                    <span className="block text-base font-semibold tracking-tight">{priceLabel(plan.amountCents)}</span>
                    <span className="text-muted-foreground text-xs">/ month</span>
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-foreground">{plan.name}</p>
                  <p className="text-muted-foreground text-xs mt-0.5">{plan.blurb}</p>
                </div>
                <ul className="mt-auto space-y-1 text-xs text-muted-foreground">
                  {plan.highlights.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      </div>

      <div id="settings-ai-requests" style={{ scrollMarginTop: 12 }}>
        <h4 className="mb-2 text-sm font-semibold text-foreground">Today&apos;s AI requests</h4>
        <p className="mb-2 text-xs text-muted-foreground" style={{ opacity: 0.9 }}>
          Usage against your current plan. Limits reset at midnight UTC.
        </p>
        <UsageMeter />
      </div>

      <div id="settings-upgrade" style={{ scrollMarginTop: 12 }} className="flex flex-wrap items-center gap-2">
        <Button onClick={() => void openSubscriptionDialog()}>Upgrade subscription</Button>
        <span className="text-xs text-muted-foreground">
          Opens checkout links and the full feature comparison.
        </span>
      </div>
    </div>
  )
}
