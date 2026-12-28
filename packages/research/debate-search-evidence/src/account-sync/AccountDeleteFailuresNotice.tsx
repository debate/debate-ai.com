"use client"

/**
 * @fileoverview The "couldn't be removed from your account" alert, with
 * **Try again** and **Dismiss**, for a panel whose history deletes go through
 * `account-delete-queue.ts`. Renders nothing while no delete has failed.
 *
 * The queue also deletes records trimmed by a per-round cap, so the wording
 * doesn't say the user deleted them.
 *
 * @module account-sync/AccountDeleteFailuresNotice
 */

import { useSyncExternalStore } from "react"
import { Button } from "../ui/primitives/button"
import type { AccountDeleteFailures } from "./account-delete-queue"

export interface AccountDeleteFailuresNoticeProps {
  failures: AccountDeleteFailures
  /** What one record is called, e.g. `"pairing"`. */
  singular: string
  plural: string
}

export function AccountDeleteFailuresNotice({ failures, singular, plural }: AccountDeleteFailuresNoticeProps) {
  const count = useSyncExternalStore(failures.subscribe, failures.count, () => 0)
  if (count === 0) return null
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
    >
      <span>
        {count} {count === 1 ? singular : plural} couldn&apos;t be removed from your account. We&apos;ll try again the
        next time you open this page.
      </span>
      <span className="flex gap-1">
        <Button type="button" variant="outline" size="sm" onClick={failures.retry}>
          Try again
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={failures.dismiss}>
          Dismiss
        </Button>
      </span>
    </div>
  )
}
