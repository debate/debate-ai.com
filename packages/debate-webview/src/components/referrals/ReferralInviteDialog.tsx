"use client"

/**
 * @fileoverview Soft invite modal for subscription referral links.
 *
 * When someone opens `/?ref=CODE` (or `/invite/CODE`), show that they
 * received an invite and can upgrade to Pro anytime — without forcing
 * checkout. The pending code + invite awareness stay in localStorage so
 * they can claim and upgrade later. Mounted once by `AppShell`.
 */

import { useEffect, useState } from "react"
import { Gift } from "lucide-react"

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../ui/primitives/dialog"
import { Button } from "../../ui/primitives/button"
import { openSubscriptionDialog } from "../../lib/stripe/subscription-dialog"
import {
  captureReferralCodeFromLocation,
  markReferralInviteModalShown,
  readPendingReferralCode,
  readReferralInviteAwareness,
  wasReferralInviteModalShown,
} from "../../lib/referrals/pending-code"
import { REFERRAL_WELCOME_DOLLARS } from "../../lib/referrals/constants"

/**
 * Opens once per captured referral code on this browser. Closing keeps the
 * invite; "Upgrade to Pro" opens the subscription dialog without requiring
 * an immediate purchase.
 */
export function ReferralInviteDialog() {
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState<string | null>(null)

  useEffect(() => {
    const captured = captureReferralCodeFromLocation()
    const invite = captured ?? readPendingReferralCode() ?? readReferralInviteAwareness()
    if (!invite) return
    if (wasReferralInviteModalShown(invite)) return
    markReferralInviteModalShown(invite)
    setCode(invite)
    setOpen(true)
  }, [])

  const onUpgrade = () => {
    setOpen(false)
    openSubscriptionDialog()
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Gift className="size-5 text-muted-foreground" aria-hidden />
            You&apos;ve been invited
          </DialogTitle>
          <DialogDescription>
            A friend shared Debate AI with you. Upgrade to Pro anytime to unlock higher AI limits and get $
            {REFERRAL_WELCOME_DOLLARS} in wallet credits as a welcome bonus — no need to subscribe right now.
          </DialogDescription>
        </DialogHeader>
        {code ? (
          <p className="text-xs text-muted-foreground">
            Invite code <span className="font-mono font-medium text-foreground">{code}</span> is saved
            on this device until you sign in and upgrade.
          </p>
        ) : null}
        <DialogFooter className="gap-2 sm:justify-between">
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Maybe later
            </Button>
          </DialogClose>
          <Button type="button" onClick={onUpgrade}>
            Upgrade to Pro
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
