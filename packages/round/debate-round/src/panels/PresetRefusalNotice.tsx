"use client"

/**
 * @fileoverview Says which preset changes the account turned down, and why.
 * Shown by `WordLimitPresetsPanel` and `debate-practice-drills`'
 * `ArgumentTreePanel`, whose lists go back to what the account has when that
 * happens (`state/accountPresetStore.ts`).
 *
 * @module panels/PresetRefusalNotice
 */

import { Button } from "../ui/primitives/button"
import type { PresetRefusal } from "../state/accountPresetStore"

function describeRefusal({ name, kind, reason }: PresetRefusal): string {
  const what =
    kind === "add"
      ? `"${name}" wasn't saved to your account.`
      : kind === "remove"
        ? `"${name}" wasn't removed from your account.`
        : `Your change to "${name}" wasn't saved to your account.`
  return reason ? `${what} ${reason}` : what
}

export function PresetRefusalNotice({
  refusals,
  onDismiss,
}: {
  refusals: PresetRefusal[]
  onDismiss: () => void
}) {
  if (refusals.length === 0) return null
  return (
    <div
      role="alert"
      className="mb-3 flex items-start justify-between gap-2 rounded-md border border-destructive/40 px-3 py-2 text-sm text-destructive"
    >
      <ul className="space-y-1">
        {refusals.map((refusal) => (
          <li key={refusal.name}>{describeRefusal(refusal)}</li>
        ))}
      </ul>
      <Button type="button" variant="ghost" size="sm" className="shrink-0" onClick={onDismiss}>
        Dismiss
      </Button>
    </div>
  )
}
