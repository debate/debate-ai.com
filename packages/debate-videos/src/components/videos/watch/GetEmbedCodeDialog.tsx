/**
 * @fileoverview Modal that shows the HTML iframe snippet for embedding a
 * watch page. Opened from the copy-link menu on the watch toolbar.
 *
 * @module components/videos/watch/GetEmbedCodeDialog
 */

"use client"

import { useEffect, useId, useState } from "react"
import { Check, Copy } from "lucide-react"
import { Button } from "../../../ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../ui/primitives/dialog"
import { buildVideoEmbedHtml } from "../../../lib/video-embed"

interface GetEmbedCodeDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Absolute embed URL (`…?embed=1`). */
  embedSrc: string
  /** Round title used as the iframe's accessible name. */
  title: string
}

/**
 * Dialog with a read-only textarea of the iframe markup and a Copy button.
 */
export function GetEmbedCodeDialog({ open, onOpenChange, embedSrc, title }: GetEmbedCodeDialogProps) {
  const [copied, setCopied] = useState(false)
  const textareaId = useId()
  const html = buildVideoEmbedHtml({ src: embedSrc, title })

  useEffect(() => {
    if (!open) setCopied(false)
  }, [open])

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function copyHtml() {
    try {
      await navigator.clipboard?.writeText(html)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Embed this video</DialogTitle>
          <DialogDescription>
            Paste this HTML on another site. The embed shows the player, titles, controls, and speech
            tabs — without the sidebar, related videos, or team stats.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2">
          <label htmlFor={textareaId} className="text-sm font-medium">
            Embed code
          </label>
          <textarea
            id={textareaId}
            readOnly
            value={html}
            rows={8}
            className="w-full resize-y rounded-md border border-input bg-muted/40 px-3 py-2 font-mono text-xs leading-relaxed text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button type="button" onClick={() => void copyHtml()} aria-label="Copy embed code">
            {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
            <span className="ml-1.5">{copied ? "Copied" : "Copy"}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
