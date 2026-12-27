"use client"

import { Button } from "../../ui/primitives/button"

/** Shown where the plan or usage would be when it couldn't be read, instead of a blank space. */
export function SubscriptionLoadFailed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm">
      <span className="text-muted-foreground">Couldn&apos;t load {what}. Your plan hasn&apos;t changed.</span>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}
