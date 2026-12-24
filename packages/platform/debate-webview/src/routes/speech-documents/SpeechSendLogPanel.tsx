"use client"

/**
 * @fileoverview Client component backing `/speech-documents` — a live
 * history of everything the Reason Editor has actually sent into the
 * designated speech document via Debate Editor's send-to-speech commands
 * (mark a pane as the speech doc, then the backtick / Alt-backtick
 * shortcuts, or the ribbon's "Send to Speech" buttons).
 *
 * This replaces the prior panel here, which read the OLD `reason-editor`
 * (TipTap) package's `Mod-Shift-S` / "→Speech"-button flow — a command
 * that no longer exists in the live Debate Editor `/reason-editor`
 * route, so that panel could never show anything a user actually did.
 * `speechSendLogStore` (from `debate-editor`'s headless
 * `/engine` entry point — no ProseMirror or React pulled in here) is
 * populated by the real `insertSpeechSlice` call point instead, so this
 * page now reflects what actually happened in the live editor.
 *
 * A `?entry=` query param (`buildSpeechSendOpenHref`) names one entry by its
 * own `id` — the link the account's saved-data API puts on each
 * sent-speech row. That entry is outlined and scrolled into view once it
 * renders (possibly after the account merge adopts it). Until
 * `useSpeechSendLogSync`'s one-time account merge has settled, an id that
 * isn't here yet shows "Looking for the linked sent speech in your account…";
 * once settled the note says it isn't on this device or in your account, or
 * that the account couldn't be checked (signed out / offline).
 *
 * Above the list, "Fallacy hints across your sent speeches" runs the offline
 * fallacy heuristic (`FallacyFrequencySummary` from `debate-speech-writer`)
 * over the same entries, so the count follows the account's synced
 * `saved_speech_send_log` rows and a removed entry drops out at once.
 *
 * When the account fails to delete a removed or cleared entry, an alert above
 * the list says so, with "Try again" and "Dismiss".
 *
 * @module app/speech-documents/SpeechSendLogPanel
 */

import { useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Send, Trash2 } from "lucide-react"
import {
  speechSendLogStore,
  type SpeechSendLogEntry,
} from "@debate-ai/editor/engine"
import { Button } from "../../ui/primitives/button"
import { EmptyState } from "../../ui/panels/panel-shell"
import { AnimatedLoader } from "../../ui/loaders/AnimatedLoader"
import { useSpeechSendLogSync } from "../../lib/hooks/useSpeechSendLogSync"
import { SPEECH_SEND_LINK_PARAM } from "../../lib/speech-send-log-client"
import { sentSpeechFallacySpeeches } from "../../lib/speech-send-fallacy-speeches"
import { FallacyFrequencySummary } from "@debate-ai/speech-writer/src/ui/FallacyFrequencySummary"

function formatSentAt(sentAt: number): string {
  try {
    return new Date(sentAt).toLocaleString()
  } catch {
    return ""
  }
}

export function SpeechSendLogPanel() {
  const [entries, setEntries] = useState<SpeechSendLogEntry[]>([])
  const [loaded, setLoaded] = useState(false)
  const { synced, settled, removeEntry, clearAll, failedDeleteCount, retryFailedDeletes, dismissFailedDeletes } =
    useSpeechSendLogSync()

  useEffect(() => {
    let cancelled = false
    void speechSendLogStore.init().then(() => {
      if (cancelled) return
      setEntries(speechSendLogStore.list())
      setLoaded(true)
    })
    const unsubscribe = speechSendLogStore.subscribe((next) => {
      if (!cancelled) setEntries(next)
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [])

  const newestFirst = useMemo(() => [...entries].reverse(), [entries])
  const sentSpeeches = useMemo(() => sentSpeechFallacySpeeches(newestFirst), [newestFirst])

  const searchParams = useSearchParams()
  const linkedEntryId = searchParams?.get(SPEECH_SEND_LINK_PARAM)?.trim() || null
  const linkedEntryFound = linkedEntryId !== null && entries.some((entry) => entry.id === linkedEntryId)
  const linkedRef = useRef<HTMLLIElement | null>(null)
  const scrolledToRef = useRef<string | null>(null)

  useEffect(() => {
    if (!linkedEntryFound || !linkedEntryId || scrolledToRef.current === linkedEntryId) return
    const node = linkedRef.current
    if (!node) return
    scrolledToRef.current = linkedEntryId
    node.scrollIntoView?.({ block: "center" })
  }, [linkedEntryFound, linkedEntryId])

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-semibold">Speech Documents</h1>
        {entries.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearAll}
          >
            Clear history
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground mb-1">
        A history of everything sent into your designated speech document
        from the Reason Editor. Open{" "}
        <a href="/reason-editor" className="underline underline-offset-2">
          Reason Editor
        </a>
        , mark a document as the speech doc (File menu → Speech → "Mark /
        Unmark Active Doc as the Speech Doc"), then send a selection or
        card with the backtick (`) key — or Alt-backtick to send at the
        end — from any other open document.
      </p>
      <p className="text-xs text-muted-foreground mb-6">
        {synced ? "This history is synced to your account." : "Sign in to sync this history to your account."}
      </p>

      {failedDeleteCount > 0 && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <span>
            {failedDeleteCount === 1
              ? "1 removed speech couldn't be deleted from your account."
              : `${failedDeleteCount} removed speeches couldn't be deleted from your account.`}{" "}
            We&apos;ll try again the next time you open this page.
          </span>
          <span className="flex gap-1">
            <Button variant="outline" size="sm" onClick={retryFailedDeletes}>
              Try again
            </Button>
            <Button variant="ghost" size="sm" onClick={dismissFailedDeletes}>
              Dismiss
            </Button>
          </span>
        </div>
      )}

      {loaded && linkedEntryId !== null && !linkedEntryFound && (
        <p role="status" className="mb-4 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          {!settled
            ? "Looking for the linked sent speech in your account…"
            : synced
              ? "The linked sent speech isn't on this device or in your account. It may have been removed."
              : "The linked sent speech isn't on this device, and your account couldn't be checked (signed out or offline)."}
        </p>
      )}

      {!loaded ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : newestFirst.length === 0 ? (
        <EmptyState
          title="Nothing sent yet."
          message="Mark a document as the speech doc, then press the backtick key with a selection (or your cursor in a card) in another open document."
          icon={<Send className="h-4 w-4" />}
        />
      ) : (
        <>
          <section
            aria-labelledby="speech-send-fallacy-heading"
            className="mb-4 space-y-2 rounded-md border border-border bg-card p-3 shadow-sm"
          >
            <h2 id="speech-send-fallacy-heading" className="text-sm font-semibold text-foreground">
              Fallacy hints across your sent speeches
            </h2>
            <p className="text-xs text-muted-foreground">
              Counted from every entry below. Remove an entry and it drops out of the count.
            </p>
            <FallacyFrequencySummary
              speeches={sentSpeeches}
              emptyMessage="None of these sends has any text to scan yet."
            />
          </section>
          <ul className="space-y-3">
            {newestFirst.map((entry) => (
              <li
                key={entry.id}
                ref={entry.id === linkedEntryId ? linkedRef : undefined}
                data-linked={entry.id === linkedEntryId || undefined}
                aria-current={entry.id === linkedEntryId ? "true" : undefined}
                className={`rounded-md border p-3 ${entry.id === linkedEntryId ? "border-primary ring-2 ring-primary/30" : "border-border"}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span>{formatSentAt(entry.sentAt)}</span>
                    <span className="rounded bg-muted px-1.5 py-0.5">
                      {entry.atEnd ? "sent to end" : "sent at cursor"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeEntry(entry.id)}
                    aria-label="Remove entry"
                    className="-m-1.5 rounded p-1.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-2 text-sm whitespace-pre-wrap">{entry.text}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
