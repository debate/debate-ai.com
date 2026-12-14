"use client"

/**
 * The sidebar's "File manager" dialog: a full-window SVAR file manager over
 * the reader's files and the Topic Starters (see `FileManagerView`). The
 * widget is loaded only when the dialog first opens, so the sidebar, which is
 * on every page, doesn't carry SVAR in its bundle.
 *
 * The dialog covers the sidebar, whose lines say why an upload, a download or
 * a save (a move) failed; `notice` shows those lines above the widget too, so
 * a move refused here is explained without closing the dialog.
 */

import { lazy, Suspense, type ReactNode } from "react"
import { Loader2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../../ui/primitives/dialog"
import type { FileManagerViewProps } from "./FileManagerView"

const FileManagerView = lazy(() => import("./FileManagerView"))

export interface FileManagerDialogProps extends Omit<FileManagerViewProps, "onDone"> {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Shown between the title and the widget, e.g. the sidebar's `FileNotices`. */
  notice?: ReactNode
}

export function FileManagerDialog({ open, onOpenChange, notice, ...props }: FileManagerDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[90vh] max-h-[90vh] w-[96vw] !max-w-[96vw] flex-col gap-2 p-3 sm:!max-w-[96vw]">
        <DialogTitle className="pr-8 text-sm">File manager</DialogTitle>
        <DialogDescription className="sr-only">
          Organise your files and folders: open, rename, move, copy, upload and delete. Topic Starters are read-only;
          copy one into your files to edit it.
        </DialogDescription>
        {notice}
        {open && (
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            }
          >
            <FileManagerView {...props} onDone={() => onOpenChange(false)} />
          </Suspense>
        )}
      </DialogContent>
    </Dialog>
  )
}
