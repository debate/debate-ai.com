"use client"

import { useEffect, useState } from "react"
import { Check, Copy, Gift, Loader2, Share2 } from "lucide-react"
import { toast } from "sonner"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../../ui/primitives/dialog"
import { Button } from "../../ui/primitives/button"
import { Input } from "../../ui/primitives/input"
import { subscribeToReferralDialog } from "../../lib/referrals/referral-dialog"
import {
  REFERRAL_REWARD_DOLLARS,
  REFERRAL_WELCOME_DOLLARS,
} from "../../lib/referrals/constants"
import { useSession } from "../../lib/hooks/useSession"

interface ReferralSummary {
  code: string
  linkPath: string
  rewardCents: number
  welcomeCents: number
  earnedCents: number
  pendingCount: number
  rewardedCount: number
  maxRewardsPerReferrer: number
  claimedAsReferee: { code: string; status: string } | null
}

function formatDollars(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`
}

/**
 * Give $50, Get $50 — shareable referral link, copy/share, and credits earned.
 * Opened from Settings → Debate Account and the sidebar account menu via
 * `openReferralDialog`. Mounted once by `AppShell`.
 */
export function ReferralDialog() {
  const [open, setOpen] = useState(false)
  const [info, setInfo] = useState<ReferralSummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const { isAuthenticated } = useSession()

  useEffect(() => {
    const unsubscribe = subscribeToReferralDialog(() => setOpen(true))
    return unsubscribe
  }, [])

  useEffect(() => {
    if (!open || !isAuthenticated) {
      if (open && !isAuthenticated) setInfo(null)
      return
    }
    let cancelled = false
    setLoading(true)
    fetch("/api/referrals")
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Could not load referral link.")
        return res.json() as Promise<ReferralSummary>
      })
      .then((data) => {
        if (!cancelled) setInfo(data)
      })
      .catch((error) => {
        if (!cancelled) {
          setInfo(null)
          toast.error(error instanceof Error ? error.message : "Could not load referral link.")
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, isAuthenticated])

  const shareUrl = info ? new URL(info.linkPath, typeof window !== "undefined" ? window.location.origin : "https://debate-ai.com").href : ""

  const copyLink = async () => {
    if (!shareUrl) return
    try {
      await navigator.clipboard?.writeText(shareUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
      toast.success("Referral link copied")
    } catch {
      toast.error("Could not copy the link.")
    }
  }

  const shareLink = async () => {
    if (!shareUrl || !info) return
    const title = `Debate AI — Give $${REFERRAL_REWARD_DOLLARS}, Get $${REFERRAL_WELCOME_DOLLARS}`
    const text = `Join Debate AI with my link — you get ${formatDollars(info.welcomeCents)} in credits after your first Pro payment (past any trial), and I get ${formatDollars(info.rewardCents)} too.`
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text, url: shareUrl })
        return
      } catch {
        // Fall through to copy when the share sheet is dismissed or unavailable.
      }
    }
    await copyLink()
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Gift className="size-5 text-muted-foreground" aria-hidden />
            {`Give $${REFERRAL_REWARD_DOLLARS}, Get $${REFERRAL_WELCOME_DOLLARS}`}
          </DialogTitle>
          <DialogDescription>
            Share Debate AI with a friend. After their first Pro payment (past any free trial), you both get $
            {REFERRAL_REWARD_DOLLARS} in wallet credits — up to {info?.maxRewardsPerReferrer ?? 5} successful
            referrals per account.
          </DialogDescription>
        </DialogHeader>

        {!isAuthenticated ? (
          <p className="text-sm text-muted-foreground">
            <a className="underline" href="/login">
              Sign in
            </a>{" "}
            to get your referral link.
          </p>
        ) : loading && !info ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Loading your link…
          </div>
        ) : info ? (
          <div className="flex flex-col gap-5">
            <section className="space-y-2">
              <p className="text-sm font-medium text-foreground">Your referral link</p>
              <div className="flex gap-2">
                <Input readOnly value={shareUrl} aria-label="Referral link" className="font-mono text-xs sm:text-sm" />
                <Button type="button" variant="outline" onClick={() => void copyLink()} aria-label="Copy referral link">
                  {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                </Button>
                <Button type="button" onClick={() => void shareLink()} aria-label="Share referral link">
                  <Share2 className="size-4" />
                  <span className="ml-1.5 hidden sm:inline">Share</span>
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Code <span className="font-mono font-medium text-foreground">{info.code}</span> — friends can also enter it after signing up.
              </p>
            </section>

            <section className="grid grid-cols-3 gap-3 rounded-lg border border-border bg-muted/30 p-3 text-center">
              <div>
                <p className="text-lg font-semibold tabular-nums text-foreground">{formatDollars(info.earnedCents)}</p>
                <p className="text-xs text-muted-foreground">Credits earned</p>
              </div>
              <div>
                <p className="text-lg font-semibold tabular-nums text-foreground">
                  {info.rewardedCount}/{info.maxRewardsPerReferrer}
                </p>
                <p className="text-xs text-muted-foreground">Rewards earned</p>
              </div>
              <div>
                <p className="text-lg font-semibold tabular-nums text-foreground">{info.pendingCount}</p>
                <p className="text-xs text-muted-foreground">Waiting on payment</p>
              </div>
            </section>

            <section className="space-y-1 text-sm text-muted-foreground">
              <p>
                You earn {formatDollars(info.rewardCents)} when a friend&apos;s card is charged for Pro after any trial.
                They get {formatDollars(info.welcomeCents)} as a welcome bonus on that same first payment. Trial
                periods do not count.
              </p>
              <p>
                Cap: {info.maxRewardsPerReferrer} successful rewards per referrer. Credits land in your File Market
                wallet and can buy research files.
              </p>
            </section>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Could not load your referral link. Try again in a moment.</p>
        )}
      </DialogContent>
    </Dialog>
  )
}
