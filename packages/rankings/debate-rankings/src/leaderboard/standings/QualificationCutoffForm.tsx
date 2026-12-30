"use client"

/**
 * @fileoverview Sets who qualifies in the team standings: a minimum number of
 * points, a number of teams, or both. Saved to the account's settings through
 * `useQualificationCutoff`.
 *
 * The fields show the saved cutoff until one is edited, so an account answer
 * that arrives late never replaces what is being typed.
 *
 * @module leaderboard/standings/QualificationCutoffForm
 */

import { useState, type FormEvent } from "react"
import { parseQualificationCutoffInput, type QualificationStatus } from "../../state/qualificationCutoff"
import { Button } from "../ui/primitives/button"
import { Input } from "../ui/primitives/input"
import type { UseQualificationCutoffResult } from "./useQualificationCutoff"

export interface QualificationCutoffFormProps {
  qualification: UseQualificationCutoffResult
  /** Every ranked team's status under the saved cutoff, or `null` without one. */
  statuses: ReadonlyMap<string, QualificationStatus> | null
}

export function QualificationCutoffForm({ qualification, statuses }: QualificationCutoffFormProps) {
  const { cutoff, account, accountSave, save, retry } = qualification
  const [draft, setDraft] = useState<{ minPoints: string; maxQualifiers: string } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const fields = draft ?? {
    minPoints: cutoff?.minPoints?.toString() ?? "",
    maxQualifiers: cutoff?.maxQualifiers?.toString() ?? "",
  }
  const edit = (change: Partial<typeof fields>) => {
    setDraft({ ...fields, ...change })
    setError(null)
  }

  const apply = (next: typeof cutoff) => {
    setDraft(null)
    setError(null)
    void save(next)
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    const parsed = parseQualificationCutoffInput(fields.minPoints, fields.maxQualifiers)
    if ("error" in parsed) setError(parsed.error)
    else apply(parsed.cutoff)
  }

  const qualified = statuses ? [...statuses.values()].filter((status) => status === "qualified").length : 0

  return (
    <div className="space-y-2 rounded-md border border-border p-3">
      <h3 className="font-medium">Qualification cutoff</h3>
      <p className="text-xs text-muted-foreground">
        Mark which teams qualify, by minimum points, by number of teams, or both.{" "}
        {account === "signed-out" ? "Saved in this browser until you sign in." : "Saved to your account."}
      </p>
      <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3" aria-label="Qualification cutoff">
        <label className="block w-36 space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">Minimum points</span>
          <Input type="number" min={0} step="any" value={fields.minPoints} onChange={(e) => edit({ minPoints: e.target.value })} />
        </label>
        <label className="block w-36 space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">Number of teams</span>
          <Input type="number" min={1} step={1} value={fields.maxQualifiers} onChange={(e) => edit({ maxQualifiers: e.target.value })} />
        </label>
        <Button type="submit" variant="outline">
          Save cutoff
        </Button>
        {cutoff && (
          <Button type="button" variant="ghost" onClick={() => apply(null)}>
            Remove cutoff
          </Button>
        )}
      </form>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {statuses && statuses.size > 0 && (
        <p data-testid="qualification-summary">
          {qualified} of {statuses.size} team{statuses.size === 1 ? "" : "s"} {qualified === 1 ? "qualifies" : "qualify"}.
        </p>
      )}
      {accountSave !== "ok" && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-destructive">
          <span>Your cutoff change is in this browser but hasn&apos;t reached your account.</span>
          <Button type="button" variant="outline" size="sm" disabled={accountSave === "retrying"} onClick={() => void retry()}>
            {accountSave === "retrying" ? "Trying again…" : "Try again"}
          </Button>
        </div>
      )}
    </div>
  )
}
