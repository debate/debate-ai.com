"use client"

/**
 * Asks before a personal file or folder is deleted. The sidebar tree and the
 * file manager both delete through here, so a mis-click on Delete cannot
 * remove a file with no way back.
 */

import { Button } from "../../ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../ui/primitives/dialog"

export interface DeleteFileTarget {
  id: number
  title: string
  isFolder: boolean
}

export function deleteFileConfirmMessage(targets: readonly DeleteFileTarget[]): string {
  if (targets.length === 1) {
    const target = targets[0]!
    const name = target.title.trim() || "Untitled"
    return target.isFolder
      ? `Delete “${name}” and everything in it? This can't be undone.`
      : `Delete “${name}”? This can't be undone.`
  }
  return `Delete ${targets.length} items? This can't be undone.`
}

export function deleteFileDialogTitle(targets: readonly DeleteFileTarget[] | null): string {
  if (targets?.length === 1) return targets[0]!.isFolder ? "Delete folder?" : "Delete file?"
  return "Delete files?"
}

export function DeleteFileDialog({
  targets,
  onCancel,
  onConfirm,
}: {
  targets: readonly DeleteFileTarget[] | null
  onCancel: () => void
  onConfirm: () => void
}) {
  const open = targets != null && targets.length > 0
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{deleteFileDialogTitle(targets)}</DialogTitle>
          <DialogDescription>{targets ? deleteFileConfirmMessage(targets) : ""}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" onClick={onConfirm}>
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
