/**
 * @fileoverview The modal a team profile's toolbar buttons open ("Simulate
 * matchup", "Prediction markets"): the same native `<dialog>` the profile's
 * other modals use (see `ElimRankDialog`), closed by its X button, Escape or a
 * click on the backdrop. Its children mount only while it is open, so a heavy
 * section fetches nothing until the modal is first shown.
 * @module leaderboard/profile/ProfileModal
 */

"use client"

import { useEffect, useRef, type ReactNode } from "react"
import { X } from "lucide-react"
import { Button } from "../ui/primitives/button"

export interface ProfileModalProps {
  open: boolean
  onClose: () => void
  /** Accessible name of the dialog; the content brings its own visible heading. */
  label: string
  children: ReactNode
}

/**
 * A scrollable modal over the page. On a phone it is nearly full width and
 * scrolls inside the dialog rather than the page behind it.
 */
export function ProfileModal({ open, onClose, label, children }: ProfileModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal()
      else dialog.setAttribute("open", "")
    } else if (!open && dialog.open) {
      if (typeof dialog.close === "function") dialog.close()
      else dialog.removeAttribute("open")
    }
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      aria-label={label}
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="m-auto w-[min(48rem,calc(100vw-1rem))] max-h-[90vh] max-h-[90dvh] overflow-hidden rounded-lg border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
    >
      {open && (
        <div className="flex max-h-[90vh] max-h-[90dvh] flex-col">
          <div className="flex shrink-0 justify-end px-2 pt-2">
            <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close">
              <X aria-hidden />
            </Button>
          </div>
          <div
            data-profile-modal-body
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4 sm:px-4 [&>section]:mt-0 [&>section]:border-0 [&>section]:p-0 [&>section]:shadow-none"
          >
            {children}
          </div>
        </div>
      )}
    </dialog>
  )
}
