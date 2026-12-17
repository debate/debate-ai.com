"use client"

/**
 * The lines that explain what just went wrong with the reader's files: what an
 * upload couldn't take, why a download failed, and why a save was refused
 * (`saveRefusal` from `ReasonDocsProvider`, with the button that downloads the
 * unsaved copies of a file deleted elsewhere).
 *
 * The sidebar shows these under the trees. The File manager dialog covers the
 * sidebar, so it shows the same lines above the widget (`notice` on
 * `FileManagerDialog`): a move refused there is undone in the dialog, and this
 * is where the reader learns why without closing it.
 */

import { Download, X } from "lucide-react"
import { cn } from "../../ui/lib/utils"
import { unsavedCopyLabel } from "../../lib/reason-docs/save-refusal"

export interface SaveRefusalLineProps {
  /** The refusal sentence; nothing renders without one. */
  message: string | null
  /** How many unsaved copies the refusal kept (0 hides the download button). */
  unsavedCopyCount: number
  onDownloadUnsaved: () => void
  onDismiss: () => void
  className?: string
}

/** One refusal line with its Dismiss button (`role="alert"`). */
export function SaveRefusalLine({ message, unsavedCopyCount, onDownloadUnsaved, onDismiss, className }: SaveRefusalLineProps) {
  if (!message) return null
  return (
    <div role="alert" className={cn("flex shrink-0 items-start gap-1 text-xs text-destructive", className)}>
      <div className="min-w-0 flex-1">
        <p>{message}</p>
        {unsavedCopyCount > 0 && (
          <button
            type="button"
            onClick={onDownloadUnsaved}
            className="mt-1 inline-flex items-center gap-1 rounded font-medium underline underline-offset-2 hover:no-underline"
          >
            <Download className="size-3" aria-hidden />
            {unsavedCopyLabel(unsavedCopyCount)}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        className="shrink-0 rounded p-0.5 hover:bg-destructive/10"
      >
        <X className="size-3" aria-hidden />
      </button>
    </div>
  )
}

export interface FileNoticesProps extends Omit<SaveRefusalLineProps, "message" | "className"> {
  /** What the last upload couldn't take, one line each. */
  importErrors: readonly string[]
  /** Why the last downloads failed; blank entries are skipped. */
  downloadErrors: ReadonlyArray<string | null>
  saveRefusal: string | null
  className?: string
}

/** True when {@link FileNotices} would render anything for these values. */
export function hasFileNotices({
  importErrors,
  downloadErrors,
  saveRefusal,
}: Pick<FileNoticesProps, "importErrors" | "downloadErrors" | "saveRefusal">): boolean {
  return importErrors.length > 0 || downloadErrors.some(Boolean) || Boolean(saveRefusal)
}

/** All of the reader's file notices in one block, for the File manager dialog. */
export function FileNotices({ importErrors, downloadErrors, saveRefusal, className, ...refusal }: FileNoticesProps) {
  if (!hasFileNotices({ importErrors, downloadErrors, saveRefusal })) return null
  const failures = [...importErrors, ...downloadErrors.filter((line): line is string => Boolean(line))]
  return (
    <div className={cn("shrink-0 space-y-1", className)} data-testid="file-notices">
      {failures.length > 0 && (
        <ul className="space-y-1 text-xs text-destructive">
          {failures.map((message, index) => (
            <li key={`${index}:${message}`}>{message}</li>
          ))}
        </ul>
      )}
      <SaveRefusalLine message={saveRefusal} {...refusal} />
    </div>
  )
}
