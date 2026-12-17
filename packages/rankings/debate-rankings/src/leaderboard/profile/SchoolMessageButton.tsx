/**
 * @fileoverview "Message" control on a school profile meta row: opens a small
 * dialog so a signed-in visitor can leave a note for the school's coaches.
 * Coaches read those notes after claiming the school (see SchoolOwnerPanel).
 * @module leaderboard/profile/SchoolMessageButton
 */

"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { MessageSquare } from "lucide-react"
import { Button } from "../ui/primitives/button"
import { fetchFollowState } from "../follows/profile-follows"
import { MAX_SCHOOL_MESSAGE_LENGTH, sendSchoolMessage } from "../../schools/school-messages"

/** Props for {@link SchoolMessageButton}. */
export interface SchoolMessageButtonProps {
  /** The school's `@handle`. */
  slug: string
  /** Display name used in the dialog title. */
  name: string
}

/**
 * Outline "Message" button that opens a native dialog to send a school message.
 * Signed-out viewers get a sign-in link instead.
 */
export function SchoolMessageButton({ slug, name }: SchoolMessageButtonProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const [body, setBody] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    if (!slug) return
    let cancelled = false
    fetchFollowState("school", slug)
      .then((state) => {
        if (!cancelled) setSignedIn(state.signedIn)
      })
      .catch(() => {
        if (!cancelled) setSignedIn(null)
      })
    return () => {
      cancelled = true
    }
  }, [slug])

  const open = () => {
    setError(null)
    setSent(false)
    const dialog = dialogRef.current
    if (!dialog) return
    if (typeof dialog.showModal === "function") dialog.showModal()
    else dialog.setAttribute("open", "")
  }

  const close = () => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (typeof dialog.close === "function") dialog.close()
    else dialog.removeAttribute("open")
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setPending(true)
    setError(null)
    try {
      await sendSchoolMessage(slug, body)
      setBody("")
      setSent(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send your message.")
    } finally {
      setPending(false)
    }
  }

  if (signedIn === false) {
    return (
      <Button asChild size="sm" variant="outline">
        <a href="/login">
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
          Sign in to message
        </a>
      </Button>
    )
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={signedIn !== true}
        onClick={open}
        data-testid="school-message-button"
      >
        <MessageSquare className="h-4 w-4" aria-hidden="true" />
        Message
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby="school-message-title"
        onClose={() => {
          setError(null)
          setSent(false)
        }}
        onClick={(event) => event.target === event.currentTarget && close()}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        <form onSubmit={submit} className="space-y-3 p-4">
          <header className="flex items-start justify-between gap-3">
            <div>
              <h2 id="school-message-title" className="text-base font-semibold">
                Message {name}
              </h2>
              <p className="text-sm text-muted-foreground">Coaches who claim this school will see your note.</p>
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={close} aria-label="Close">
              Close
            </Button>
          </header>
          {sent ? (
            <p className="text-sm text-muted-foreground" data-testid="school-message-sent">
              Sent. Coaches will see it on this school&apos;s page.
            </p>
          ) : (
            <>
              <textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                maxLength={MAX_SCHOOL_MESSAGE_LENGTH}
                rows={5}
                required
                placeholder="Write a short message for the coaches…"
                className="border-input w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
                data-testid="school-message-body"
              />
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">
                  {body.trim().length}/{MAX_SCHOOL_MESSAGE_LENGTH}
                </span>
                <Button type="submit" size="sm" disabled={pending || !body.trim()}>
                  {pending ? "Sending…" : "Send message"}
                </Button>
              </div>
            </>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </form>
      </dialog>
    </>
  )
}
