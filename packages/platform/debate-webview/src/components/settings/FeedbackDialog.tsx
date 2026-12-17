"use client"

/**
 * @fileoverview The Settings footer's Feedback dialog: a free-length message
 * (and an email only for guests), sent to `POST /api/feedback` and read on the
 * admin page's Feedback tab. Signed-in readers never see the email field — the
 * route uses their account address when a reply needs one. Guests and
 * signed-in users can attach an optional tab/window screen recording (up to
 * two minutes). The server allows one submission an hour.
 */

import { useEffect, useState, type FormEvent } from "react"
import { CheckCircle2, MonitorUp, Square, Trash2 } from "lucide-react"
import { Button } from "../../ui/primitives/button"
import { Input } from "../../ui/primitives/input"
import { Label } from "../../ui/primitives/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../ui/primitives/dialog"
import { cn } from "../../ui/lib/utils"
import { useSession } from "../../lib/hooks/useSession"
import {
  FEEDBACK_TYPES,
  FEEDBACK_TYPE_LABELS,
  isFeedbackEmail,
  MAX_FEEDBACK_LENGTH,
  type FeedbackType,
} from "../../lib/feedback/feedback"
import {
  FEEDBACK_RECORDING_FIELD,
  FEEDBACK_RECORDING_MAX_SECONDS,
  feedbackRecordingExtension,
  formatFeedbackRecordingClock,
} from "../../lib/feedback/screen-recording"
import { useFeedbackScreenRecording } from "../../lib/feedback/useFeedbackScreenRecording"

export function FeedbackDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { user } = useSession()
  const isGuest = !user
  const [email, setEmail] = useState("")
  const [message, setMessage] = useState("")
  const [type, setType] = useState<FeedbackType>("feedback")
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle")
  const [error, setError] = useState<string | null>(null)
  const recording = useFeedbackScreenRecording(open && status !== "sent")

  // A fresh form each time the dialog opens after a send.
  useEffect(() => {
    if (open && status === "sent") {
      setStatus("idle")
      setMessage("")
      setType("feedback")
    }
    if (open) setError(null)
    // Runs on open only: resetting on a status change would hide the thank-you.
  }, [open])

  const canSend =
    message.trim().length > 0 &&
    status !== "sending" &&
    recording.phase !== "recording" &&
    recording.phase !== "starting" &&
    (isGuest ? isFeedbackEmail(email.trim()) : true)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!canSend) return
    setStatus("sending")
    setError(null)
    try {
      const page = window.location.pathname
      let res: Response
      if (recording.blob) {
        const form = new FormData()
        form.set("message", message)
        form.set("type", type)
        form.set("page", page)
        if (isGuest) form.set("email", email.trim())
        const ext = feedbackRecordingExtension(recording.blob.type || "video/webm")
        form.set(FEEDBACK_RECORDING_FIELD, recording.blob, `feedback-screen.${ext}`)
        res = await fetch("/api/feedback", {
          method: "POST",
          credentials: "include",
          body: form,
        })
      } else {
        const body: Record<string, string> = {
          message,
          type,
          page,
        }
        // Guests supply a reply address; signed-in posts omit it so the server
        // uses the account email and clients cannot spoof another address.
        if (isGuest) body.email = email.trim()
        res = await fetch("/api/feedback", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string
        recordingStored?: boolean
      }
      if (!res.ok) throw new Error(data.error || "Could not send your feedback. Please try again.")
      if (data.recordingStored === false) {
        // Text still landed; recording skipped because R2 was unbound.
        setError(null)
      }
      recording.discard()
      setStatus("sent")
    } catch (err) {
      setError((err as Error).message)
      setStatus("idle")
    }
  }

  const remaining = Math.max(0, FEEDBACK_RECORDING_MAX_SECONDS - recording.elapsedSeconds)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {status === "sent" ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <CheckCircle2 className="h-10 w-10 text-primary" />
            <DialogTitle>Thanks for the feedback</DialogTitle>
            <DialogDescription>We read every message. You can send more in an hour.</DialogDescription>
            <Button className="mt-2" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Send feedback</DialogTitle>
              <DialogDescription>
                Ideas, bugs, anything. Write as much as you like — we&apos;ll reply by email if needed.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Label id="feedback-type-label">Type</Label>
              <div
                role="radiogroup"
                aria-labelledby="feedback-type-label"
                className="bg-muted text-muted-foreground grid h-9 w-full grid-cols-3 items-center rounded-lg p-[3px]"
              >
                {FEEDBACK_TYPES.map((value) => {
                  const selected = type === value
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setType(value)}
                      className={cn(
                        "inline-flex h-[calc(100%-1px)] items-center justify-center rounded-md border border-transparent px-2 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] sm:text-sm",
                        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:outline-ring focus-visible:ring-[3px] focus-visible:outline-1",
                        selected
                          ? "bg-background text-foreground shadow-sm dark:border-input dark:bg-input/30"
                          : "text-foreground dark:text-muted-foreground",
                      )}
                    >
                      {FEEDBACK_TYPE_LABELS[value]}
                    </button>
                  )
                })}
              </div>
            </div>
            {isGuest && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="feedback-email">Email</Label>
                <Input
                  id="feedback-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor="feedback-message">Feedback</Label>
              <textarea
                id="feedback-message"
                required
                value={message}
                maxLength={MAX_FEEDBACK_LENGTH}
                onChange={(e) => setMessage(e.target.value)}
                rows={8}
                placeholder="What should we know?"
                className="border-input bg-transparent placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 min-h-40 max-h-[50vh] w-full resize-y rounded-md border px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
              />
            </div>
            {recording.supported && (
              <div className="flex flex-col gap-2">
                <Label id="feedback-recording-label">Screen recording</Label>
                <p id="feedback-recording-help" className="text-muted-foreground text-xs">
                  Optional. Capture a tab or window for up to two minutes to show the bug.
                </p>
                <div
                  className="flex flex-wrap items-center gap-2"
                  role="group"
                  aria-labelledby="feedback-recording-label"
                  aria-describedby="feedback-recording-help"
                >
                  {recording.phase === "recording" || recording.phase === "starting" ? (
                    <>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={recording.stop}
                        disabled={recording.phase === "starting"}
                      >
                        <Square className="h-3.5 w-3.5" aria-hidden="true" />
                        Stop recording
                      </Button>
                      <span
                        className="text-muted-foreground text-xs tabular-nums"
                        aria-live="polite"
                        data-testid="feedback-recording-status"
                      >
                        {recording.phase === "starting"
                          ? "Pick a tab or window…"
                          : `Recording ${formatFeedbackRecordingClock(recording.elapsedSeconds)} · stops at ${formatFeedbackRecordingClock(remaining)} left`}
                      </span>
                    </>
                  ) : recording.phase === "ready" && recording.blob ? (
                    <>
                      <span
                        className="text-foreground text-xs"
                        data-testid="feedback-recording-status"
                      >
                        Recording ready ({formatFeedbackRecordingClock(recording.elapsedSeconds)},{" "}
                        {Math.max(1, Math.round(recording.blob.size / 1024))} KB)
                      </span>
                      <Button type="button" variant="outline" size="sm" onClick={recording.discard}>
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Discard
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void recording.start()}
                      disabled={status === "sending"}
                    >
                      <MonitorUp className="h-3.5 w-3.5" aria-hidden="true" />
                      Record screen
                    </Button>
                  )}
                </div>
                {recording.error && (
                  <p role="alert" className="text-destructive text-sm">
                    {recording.error}
                  </p>
                )}
              </div>
            )}
            {error && (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!canSend}>
                {status === "sending" ? "Sending…" : "Send feedback"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
