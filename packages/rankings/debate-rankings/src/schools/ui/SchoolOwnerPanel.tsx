"use client"

/**
 * @fileoverview School owner panel: the claim link for visitors to an
 * unclaimed school page, and the coach inbox of messages left on the page
 * once the viewer owns the school.
 */

import { useEffect, useState } from "react"
import Link from "next/link"
import { Button } from "../../ui/primitives/button"
import { fetchSchoolPage, type SchoolPageData } from "../school-claims"
import { fetchSchoolMessages, type SchoolMessage } from "../school-messages"

/**
 * Loads a school page's owner-managed data. The page loads it rather than the
 * panel, because a created school with no rankings needs its name before the
 * profile decides whether there is a page to show at all.
 */
export function useSchoolPageData(slug: string) {
  const [data, setData] = useState<SchoolPageData | null>(null)
  useEffect(() => {
    let cancelled = false
    setData(null)
    fetchSchoolPage(slug)
      .then((loaded) => {
        if (!cancelled) setData(loaded)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [slug])
  return [data, setData] as const
}

function formatWhen(ms: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(ms))
  } catch {
    return new Date(ms).toLocaleString()
  }
}

/** Inbox of messages left for the school's coaches. */
function SchoolMessagesInbox({ slug }: { slug: string }) {
  const [messages, setMessages] = useState<SchoolMessage[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setMessages(null)
    setError(null)
    fetchSchoolMessages(slug)
      .then((loaded) => {
        if (!cancelled) setMessages(loaded)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Couldn't load messages.")
      })
    return () => {
      cancelled = true
    }
  }, [slug, attempt])

  return (
    <section className="mt-4 rounded-lg border bg-card p-4" data-testid="school-messages-inbox" aria-label="Messages for coaches">
      <h2 className="text-sm font-medium text-foreground">Messages for coaches</h2>
      <p className="mt-1 text-xs text-muted-foreground">Notes visitors left on this school page.</p>
      {error && (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-2">
          <p className="text-sm text-destructive">{error}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </Button>
        </div>
      )}
      {!error && messages === null && <p className="mt-2 text-sm text-muted-foreground">Loading messages…</p>}
      {!error && messages && messages.length === 0 && (
        <p className="mt-2 text-sm text-muted-foreground">No messages yet.</p>
      )}
      {messages && messages.length > 0 && (
        <ul className="mt-3 space-y-3">
          {messages.map((message) => (
            <li key={message.id} className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="font-medium text-foreground">{message.senderName}</span>
                <time className="text-xs text-muted-foreground" dateTime={new Date(message.createdAt).toISOString()}>
                  {formatWhen(message.createdAt)}
                </time>
              </div>
              <p className="mt-1 whitespace-pre-wrap text-foreground">{message.body}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * @param props.data - The page data, from {@link useSchoolPageData}.
 */
export function SchoolOwnerPanel({ data }: { data: SchoolPageData | null }) {
  if (!data) return null
  if (data.canManage) {
    return <SchoolMessagesInbox slug={data.slug} />
  }
  const empty = !data.logo && data.owners.length === 0 && data.members.length === 0
  if (empty) {
    return (
      <p className="mt-2 text-sm text-muted-foreground">
        Coach here?{" "}
        <Link href="/settings?category=my-school" className="underline underline-offset-4">
          Claim this school
        </Link>
        .
      </p>
    )
  }

  return null
}
