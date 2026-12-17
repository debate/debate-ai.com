"use client"

/**
 * @fileoverview Format-grouped Newsfeed of recent caselist files and full
 * debates (Aff + Neg speech docs), loaded from `GET /api/news/feed`.
 *
 * @module components/news/NewsfeedPanel
 */

import { useEffect, useState } from "react"
import { FileText, Swords } from "lucide-react"

/** Mirrors `NewsfeedPayload` from the API (kept local so the webview stays decoupled). */
interface NewsfeedItem {
  kind: "file" | "debate"
  id: string
  format: string
  title: string
  body: string
  timestamp: number
  href: string
  aff?: { school: string; team: string; cardCount: number }
  neg?: { school: string; team: string; cardCount: number }
}

interface NewsfeedFormatGroup {
  id: string
  label: string
  items: NewsfeedItem[]
}

interface NewsfeedPayload {
  since: number
  formats: NewsfeedFormatGroup[]
}

function formatWhen(timestamp: number, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - timestamp) / 60_000))
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.floor(hours / 24)
  if (days === 1) return "yesterday"
  if (days < 30) return `${days} days ago`
  return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
}

/**
 * Loads and renders the Newsfeed: one section per debate format, files and
 * full debates mixed by recency within each section.
 */
export function NewsfeedPanel() {
  const [feed, setFeed] = useState<NewsfeedPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    void fetch("/api/news/feed", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Newsfeed failed (${res.status})`)
        return (await res.json()) as NewsfeedPayload
      })
      .then((payload) => {
        if (!controller.signal.aborted) setFeed(payload)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : "Failed to load newsfeed")
        setFeed(null)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  if (loading) {
    return <p className="text-sm text-muted-foreground" data-testid="newsfeed-loading">Loading newsfeed…</p>
  }
  if (error) {
    return (
      <p className="text-sm text-destructive" data-testid="newsfeed-error" role="alert">
        {error}
      </p>
    )
  }
  if (!feed || feed.formats.length === 0) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="newsfeed-empty">
        No files or full debates from the last three months yet.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-8" data-testid="newsfeed">
      <p className="text-sm text-muted-foreground">
        Latest caselist files and full debates (Aff and Neg speech docs), last three months, newest first.
      </p>
      {feed.formats.map((group) => (
        <section key={group.id} className="flex flex-col gap-3" data-testid={`newsfeed-format-${group.id}`}>
          <h2 className="text-base font-semibold text-foreground">{group.label}</h2>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {group.items.map((item) => {
              const Icon = item.kind === "debate" ? Swords : FileText
              return (
                <li key={item.id}>
                  <a
                    href={item.href}
                    className="flex gap-3 px-3 py-3 transition-colors hover:bg-accent"
                    data-testid={`newsfeed-item-${item.kind}`}
                  >
                    <span
                      className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground"
                      aria-hidden
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-sm font-medium text-foreground">{item.title}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">{formatWhen(item.timestamp)}</span>
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">{item.body}</span>
                      {item.kind === "debate" && item.aff && item.neg ? (
                        <span className="mt-1 block text-[11px] text-muted-foreground">
                          Aff {item.aff.cardCount} cards · Neg {item.neg.cardCount} cards
                        </span>
                      ) : null}
                    </span>
                  </a>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

export default NewsfeedPanel
