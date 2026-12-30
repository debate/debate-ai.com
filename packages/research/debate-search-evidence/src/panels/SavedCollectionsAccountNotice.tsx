"use client"

/**
 * @fileoverview Says which saved-collection changes the account turned down and
 * why, and when changes are still waiting to reach it, with **Try again**.
 * Shown in `ArgumentLibraryPanel`'s "Saved collections" box; the state comes
 * from `state/savedArgumentCollectionsSync.ts`. Renders nothing when the
 * account has every change.
 *
 * @module panels/SavedCollectionsAccountNotice
 */

import { Button } from "../ui/primitives/button"
import type {
  SavedArgumentCollectionRefusal,
  SavedArgumentCollectionsStatus,
} from "../state/savedArgumentCollectionsSync"

function describeRefusal({ op, reason }: SavedArgumentCollectionRefusal): string {
  const rename = op.renameSavedArgumentCollection
  const what = op.addSavedArgumentCollection
    ? `"${op.addSavedArgumentCollection.name}" wasn't saved to your account.`
    : rename
      ? `"${rename.oldName}" wasn't renamed to "${rename.newName}" in your account.`
      : op.removeSavedArgumentCollection
        ? `"${op.removeSavedArgumentCollection}" wasn't removed from your account.`
        : `Your change to "${op.updateSavedArgumentCollectionTags?.name}" wasn't saved to your account.`
  return reason ? `${what} ${reason}` : what
}

const BOX =
  "flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"

export interface SavedCollectionsAccountNoticeProps {
  status: SavedArgumentCollectionsStatus
  onRetry: () => void
  onDismiss: () => void
}

export function SavedCollectionsAccountNotice({ status, onRetry, onDismiss }: SavedCollectionsAccountNoticeProps) {
  const { refusals, unsent } = status
  return (
    <>
      {refusals.length > 0 && (
        <div role="alert" className={BOX}>
          <ul className="space-y-1">
            {refusals.map((refusal, index) => (
              <li key={index}>{describeRefusal(refusal)}</li>
            ))}
          </ul>
          <Button type="button" variant="ghost" size="sm" onClick={onDismiss}>
            Dismiss
          </Button>
        </div>
      )}
      {unsent !== "none" && (
        <div role="alert" className={BOX}>
          <span>
            Your latest changes aren&apos;t saved to your account yet. They&apos;re kept in this browser.
            {unsent === "login-ended" && " Sign in again to save them."}
          </span>
          <Button type="button" variant="outline" size="sm" disabled={unsent === "retrying"} onClick={onRetry}>
            {unsent === "retrying" ? "Saving…" : "Try again"}
          </Button>
        </div>
      )}
    </>
  )
}
