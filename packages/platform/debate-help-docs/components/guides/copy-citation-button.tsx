"use client"
/**
 * @file copy-citation-button.tsx
 * @description The small Copy button on each Volume 1 paper card of the About
 * Journal page (`content/docs/journal/index.mdx`): copies the card's citation
 * to the clipboard with the same copy routine as the reference cards. The
 * control is the copy icon only; its accessible name is "Copy citation"
 * (then "Copied" or "Could not copy"). Clicks are stopped from bubbling so a
 * parent link (if any) is not followed. The paper cards themselves use
 * `JournalPaperCard` (an `<article>`, not a wrapping `<a>`) so this button and
 * any DOI link stay valid HTML. Registered in `mdx-components.tsx`.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { Check, Copy } from "lucide-react"
import { writeClipboard } from "../../lib/clipboard"
import { cn } from "../../lib/utils"

/** How long the copied state lasts, in ms. */
export const CITATION_COPIED_MS = 1800

type CopyState = "idle" | "copied" | "failed"

export function CopyCitationButton({ text }: { text: string }) {
  const [state, setState] = useState<CopyState>("idle")
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const copy = useCallback(
    async (event: { preventDefault(): void; stopPropagation(): void }) => {
      event.preventDefault()
      event.stopPropagation()
      setState((await writeClipboard(text)) ? "copied" : "failed")
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setState("idle"), CITATION_COPIED_MS)
    },
    [text],
  )

  const label = state === "copied" ? "Copied" : state === "failed" ? "Could not copy" : "Copy citation"
  return (
    <>
      <button
        type="button"
        className={cn("journal-copy", state === "copied" && "journal-copy-done")}
        data-citation-copy={state}
        aria-label={label}
        title={label}
        onClick={copy}
      >
        {state === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
      </button>
      <span role="status" className="sr-only">
        {state === "idle" ? "" : label}
      </span>
    </>
  )
}
