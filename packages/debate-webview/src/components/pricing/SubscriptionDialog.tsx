"use client"

import { useEffect, useState } from "react"
import { Gift, KeyRound } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../../ui/primitives/dialog"
import { PricingPlans, type SubscriptionInfo } from "./PricingPlans"
import { OwnAiKeyForm } from "../settings/sections/OwnAiKeySection"
import { subscribeToSubscriptionDialog } from "../../lib/stripe/subscription-dialog"
import {
  readPendingReferralCode,
  readReferralInviteAwareness,
} from "../../lib/referrals/pending-code"
import { REFERRAL_WELCOME_DOLLARS } from "../../lib/referrals/constants"

const METRIC_NAMES: Record<string, string> = {
  llmRequests: "AI requests",
  cardAiAnalyses: "card AI analyses",
  cardSearches: "card searches",
}

/**
 * User-opened subscription dialog: shows today's AI usage, the plan picker
 * with upgrade Payment Links, and the option to bring your own AI key.
 * Opened from Settings → Debate Account via `openSubscriptionDialog`. Mounted
 * once by `AppShell`.
 */
export function SubscriptionDialog() {
  const [open, setOpen] = useState(false)
  const [info, setInfo] = useState<SubscriptionInfo | null>(null)
  const [inviteCode, setInviteCode] = useState<string | null>(null)

  useEffect(() => {
    const unsubscribe = subscribeToSubscriptionDialog(() => setOpen(true))
    return unsubscribe
  }, [])

  useEffect(() => {
    if (!open) return
    setInviteCode(readPendingReferralCode() ?? readReferralInviteAwareness())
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
  }, [open])

  const canUpgrade = !!info && info.plans.length > 0
  const usage = info?.usage

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Upgrade your subscription</DialogTitle>
          <DialogDescription>
            Higher daily AI limits, billed to your account.
            {usage && (
              <>
                {" "}
                Today: {usage.llmRequests} AI requests · {usage.cardAiAnalyses} card AI analyses ·{" "}
                {usage.cardSearches} card searches. Limits reset at midnight UTC.
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        {inviteCode ? (
          <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
            <Gift className="mt-0.5 size-4 shrink-0 text-foreground" aria-hidden />
            <span>
              Your invite is saved. Sign in to claim your $
              {REFERRAL_WELCOME_DOLLARS} welcome bonus (code{" "}
              <span className="font-mono text-foreground">{inviteCode}</span>
              ). Subscribe anytime for higher AI limits.
            </span>
          </p>
        ) : null}
        {canUpgrade && <PricingPlans info={info} />}
        <section className="rounded-lg border border-border p-4">
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
            <KeyRound className="size-4" aria-hidden />
            Or bring your own key
          </p>
          <OwnAiKeyForm onSaved={() => setOpen(false)} />
        </section>
      </DialogContent>
    </Dialog>
  )
}
