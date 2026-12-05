"use client"

/**
 * @fileoverview Settings → "Saved to your account" → **Recent work**: the
 * signed-in user's newest documents, flows, rounds and practice debates in
 * one list (`GET /api/settings/saved-data/recent`), each with an icon for the
 * tool it opens in and a link straight back to it. The per-kind Manage lists
 * below stay the place to search, export, rename and delete; this is the
 * shortcut to pick up where you left off.
 *
 * Renders nothing until the list has loaded with at least one row, and
 * nothing on failure — the counts above already report a load error, so a
 * second message would only repeat it.
 *
 * @module components/settings/sections/RecentWork
 */

import { useEffect, useState } from "react"
import { Bot, FileText, Gavel, History, Table2, type LucideIcon } from "lucide-react"

/** Where Recent work is served. */
export const RECENT_WORK_URL = "/api/settings/saved-data/recent"

/** The kinds the server merges (`RECENT_WORK_KINDS` in `saved-recent-work.ts`). */
export type RecentWorkKind = "docs" | "flows" | "rounds" | "practiceRounds"

export interface RecentWorkEntry {
  kind: RecentWorkKind
  id: number
  title: string
  updatedAt: string
  href: string | null
}

/** Icon and singular label per kind, matching how the tool names its work. */
export const RECENT_WORK_KIND_META: Record<RecentWorkKind, { label: string; icon: LucideIcon }> = {
  docs: { label: "Document", icon: FileText },
  flows: { label: "Flow", icon: Table2 },
  rounds: { label: "Round", icon: Gavel },
  practiceRounds: { label: "Practice debate", icon: Bot },
}

const isKind = (value: unknown): value is RecentWorkKind => typeof value === "string" && Object.hasOwn(RECENT_WORK_KIND_META, value)

/**
 * Reads the route's `{ items }` body, keeping only well-formed rows. A body of
 * any other shape — an older server, an error page that parsed as JSON —
 * gives an empty list rather than a broken row.
 */
export function parseRecentWork(body: unknown): RecentWorkEntry[] {
  const items = (body as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) return []
  return items.flatMap((raw): RecentWorkEntry[] => {
    const r = raw as Partial<Record<keyof RecentWorkEntry, unknown>> | null
    if (!r || !isKind(r.kind) || typeof r.id !== "number" || typeof r.title !== "string" || typeof r.updatedAt !== "string") return []
    return [{ kind: r.kind, id: r.id, title: r.title, updatedAt: r.updatedAt, href: typeof r.href === "string" && r.href.startsWith("/") ? r.href : null }]
  })
}

/**
 * A short "when" for a row: "Today", "Yesterday", "N days ago" within a week,
 * else the date. `now` is injectable for tests; an unparseable date gives "".
 */
export function formatRecentWhen(updatedAt: string, now: Date = new Date()): string {
  const then = new Date(updatedAt)
  if (Number.isNaN(then.getTime())) return ""
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOfDay(now) - startOfDay(then)) / 86_400_000)
  if (days <= 0) return "Today"
  if (days === 1) return "Yesterday"
  if (days < 7) return `${days} days ago`
  return then.toLocaleDateString(undefined, { month: "short", day: "numeric", year: then.getFullYear() === now.getFullYear() ? undefined : "numeric" })
}

/** The Recent work list; `reloadKey` refetches it (bumped after a restore). */
export function RecentWork({ reloadKey = 0 }: { reloadKey?: number }) {
  const [items, setItems] = useState<RecentWorkEntry[]>([])

  useEffect(() => {
    let cancelled = false
    fetch(RECENT_WORK_URL)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((body: unknown) => !cancelled && setItems(parseRecentWork(body)))
      .catch(() => !cancelled && setItems([]))
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  if (items.length === 0) return null

  return (
    <>
      <h5 className="mb-1 mt-3 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <History className="h-3 w-3" aria-hidden="true" />
        Recent work
      </h5>
      <ul aria-label="Recent work" className="space-y-1 text-sm">
        {items.map((item) => {
          const { label, icon: Icon } = RECENT_WORK_KIND_META[item.kind]
          return (
            <li key={`${item.kind}:${item.id}`} className="flex items-center gap-2">
              <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label={label} role="img" />
              {item.href ? (
                <a href={item.href} className="min-w-0 flex-1 truncate hover:underline" title={`Open ${label.toLowerCase()} "${item.title}"`}>
                  {item.title}
                </a>
              ) : (
                <span className="min-w-0 flex-1 truncate">{item.title}</span>
              )}
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatRecentWhen(item.updatedAt)}</span>
            </li>
          )
        })}
      </ul>
    </>
  )
}
