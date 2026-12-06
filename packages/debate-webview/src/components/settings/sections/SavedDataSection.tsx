"use client"

/**
 * @fileoverview Settings → General → "Saved to your account": how many
 * documents, flows, rounds, practice debates, drill sets, judge decisions and
 * sent speeches are stored in SQL
 * under the signed-in user, from `/api/settings/saved-data`; signed-out
 * visitors see a sign-in hint instead of a request. **Manage** lists the rows
 * of one kind (`/api/settings/saved-data/[kind]`) with open / export links,
 * plus Delete for every kind the server marks `deletable`. "More saved work"
 * counts the rows tools keep in their own SQL tables (briefings, flashcard
 * decks, opponent personas…), each linked to the page that opens them, with
 * an **Export** link that downloads that table's rows as JSON, and a read-only
 * **Manage** list of its rows (`/api/settings/saved-data/more/[key]`) with
 * open / per-row export links; they are deleted in the tool that made them.
 * "Tool data" counts each synced tool's records (`saved_tool_records`), with a
 * per-tool **Export** and the same read-only **Manage** list of its records
 * (`/api/settings/saved-data/tools/[collection]`). **Recent work** (`RecentWork`)
 * lists the newest documents, flows, rounds and practice debates together, each
 * linked back to its tool.
 *
 * `manage` (the page's `?manage=` value, see `lib/settings/saved-data-manage-link`)
 * opens one Manage list as soon as the counts load and scrolls the section
 * into view, so a link can lead straight to one tool's saved records; when
 * nothing is saved under that key, a short note says so instead.
 *
 * @module components/settings/sections/SavedDataSection
 */

import { useEffect, useRef, useState } from "react"
import { Database } from "lucide-react"
import { useSession } from "../../../lib/hooks/useSession"
import { parseSavedDataManageParam, type SavedDataManageTarget } from "../../../lib/settings/saved-data-manage-link"
import { RestoreSavedData } from "./RestoreSavedData"
import { RecentWork } from "./RecentWork"

export interface SavedDataItem {
  key: string
  label: string
  count: number
  /** Tool page for this kind; absent from servers that predate open links. */
  href?: string | null
}

export interface SavedToolCollection {
  collection: string
  label: string
  count: number
  /** Tool page that owns the collection; null when that page is gone. */
  href?: string | null
}

/** A summary label, linked to its tool when there is one so the count leads straight to the work. */
function SavedLabel({ label, href }: { label: string; href?: string | null }) {
  return (
    <dt className="text-muted-foreground">
      {href ? (
        <a href={href} className="hover:text-foreground hover:underline" title={`Open ${label.toLowerCase()} in its tool`}>
          {label}
        </a>
      ) : (
        label
      )}
    </dt>
  )
}

/** A tool's own SQL table with saved rows (`SAVED_SQL_TOOLS` on the server). */
export interface SavedSqlTool {
  key: string
  label: string
  count: number
  href?: string | null
  /** Restore from export… reads this table back; absent from servers that predate it. */
  restorable?: boolean
}

export interface SavedDataSummary {
  items: SavedDataItem[]
  /** Absent from servers that predate tool-record counts. */
  tools?: SavedToolCollection[]
  /** Absent from servers that predate it; only tables with rows are listed. */
  sqlTools?: SavedSqlTool[]
  total: number
}

/**
 * Kinds the server lets a user list one by one (`ITEM_KINDS` in
 * `saved-data-items.ts`, plus `onlineDebates` from `saved-online-debates.ts`).
 */
const MANAGEABLE_KINDS = new Set(["docs", "flows", "rounds", "practiceRounds", "wordCountRounds", "drills", "judgeDecisions", "speeches", "onlineDebates"])

/** Where to remove rows of a kind Settings can't delete, shown in place of Delete. */
const REMOVE_ELSEWHERE_HINTS: Record<string, string> = {
  wordCountRounds: "To remove a word-count round, use Clear on the Word Count page — that clears it on this device and in your account.",
  drills: "To remove a drill set, use Clear on the Drill Sets page — that clears it on this device and in your account.",
  judgeDecisions: "To remove a judge decision, use Clear on the AI Judge Decision page — that clears it on this device and in your account.",
  speeches: "To remove a sent speech, use the trash button or Clear history on the Speech Documents page — that clears it on this device and in your account.",
  onlineDebates:
    "Online debates are shared with your opponent, so they stay on both records. Cancel, decline or concede one on the challenges board. Exports hold only your own side and speeches.",
}

interface ManagedPage {
  items: ManagedItem[]
  hasMore?: boolean
  /** Absent from servers that predate it, which only listed deletable kinds. */
  deletable?: boolean
}

/** Longest search the server accepts (`MAX_QUERY_LENGTH` in `saved-data-items.ts`). */
const MAX_QUERY_LENGTH = 100

/**
 * Kinds whose title can be renamed from here. Only documents: their title is
 * stored in SQL and read back by the REASON editor, so `PUT
 * /api/doc/documents/[id]` is the source of truth. Flow and round labels live
 * in the browser's flow store and are pushed up on every sync, so a rename
 * here would be overwritten — they are renamed in the flow tool instead.
 */
const RENAMABLE_KINDS = new Set(["docs"])

/** Longest title accepted from the Rename prompt. */
export const MAX_TITLE_LENGTH = 200

/** Cleans a typed title: trimmed and capped; `null` when it is blank or unchanged, so no request is sent. */
export function normalizeRenameTitle(input: string | null, current: string): string | null {
  if (input === null) return null
  const next = input.trim().slice(0, MAX_TITLE_LENGTH).trim()
  return next && next !== current ? next : null
}

interface ManagedItem {
  /** A row id; topic-board notes (`topicNotes`), rebuttal drills (`rebuttalDrills`) and online debates (`onlineDebates`) use their own text id. */
  id: number | string
  title: string
  updatedAt: string
  href: string | null
}

/** Where the work kinds' Manage lists are served (`/api/settings/saved-data/[kind]`). */
const ITEMS_BASE = "/api/settings/saved-data"

/** Where the More saved work tables' Manage lists are served (`/api/settings/saved-data/more/[key]`). */
export const MORE_SAVED_WORK_BASE = "/api/settings/saved-data/more"

/** Where the Tool data collections' Manage lists are served (`/api/settings/saved-data/tools/[collection]`). */
export const TOOL_DATA_BASE = "/api/settings/saved-data/tools"

/**
 * Builds the Manage-list URL for one page; `q` filters by title on the server
 * (`saved-data-items.ts`, or `saved-sql-tool-items.ts` under {@link MORE_SAVED_WORK_BASE}).
 */
export function manageListUrl(kind: string, offset: number, query: string, base: string = ITEMS_BASE): string {
  const params = new URLSearchParams()
  if (offset > 0) params.set("offset", String(offset))
  const q = query.trim()
  if (q) params.set("q", q)
  const search = params.toString()
  return `${base}/${encodeURIComponent(kind)}${search ? `?${search}` : ""}`
}

/** Hint shown under a More saved work Manage list, which has no Delete. */
export function removeInToolHint(label: string): string {
  return `To remove ${label.toLowerCase()}, open them in their tool — a delete here would come back from any device that still has them.`
}

/**
 * More saved work tables whose rows aren't pushed back from a device, so the
 * generic {@link removeInToolHint} would be wrong: a topic-board note lives
 * only in the account and is deleted on its board, and a rebuttal drill is
 * shared with its partner, so only a waiting one can be cancelled.
 */
export const MORE_SAVED_WORK_REMOVE_HINTS: Readonly<Record<string, string>> = {
  topicNotes: "To remove a topic board note, open its board and use Delete on the note.",
  rebuttalDrills: "A waiting rebuttal drill is cancelled on the drills board; started and finished drills stay on your record.",
}

/** Hint shown under a Tool data Manage list: each tool keeps a copy on every device, so records are removed in the tool. */
export function removeToolDataHint(label: string): string {
  return `To remove ${label} records, open ${label} — every device keeps a copy that syncs back, so a delete here wouldn't stick.`
}

/**
 * Expandable per-item list for one kind, with title search, open links and a
 * confirmed delete. `base` points it at the More saved work routes, whose
 * lists are read-only; `removeHint` then replaces Delete.
 */
function ManageKind({ kind, label, onDeleted, base = ITEMS_BASE, removeHint }: { kind: string; label: string; onDeleted: () => void; base?: string; removeHint?: string }) {
  const [items, setItems] = useState<ManagedItem[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [deletable, setDeletable] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  /** Bumped by **Try again** to re-run the first-page load. */
  const [attempt, setAttempt] = useState(0)
  /** Text in the search box, and the query the shown list was actually fetched with. */
  const [draft, setDraft] = useState("")
  const [query, setQuery] = useState("")

  /** Fetches one page after `offset` rows; `hasMore` and `deletable` are absent from servers that predate them. */
  async function fetchPage(offset: number) {
    const res = await fetch(manageListUrl(kind, offset, query, base))
    if (!res.ok) throw new Error(String(res.status))
    return (await res.json()) as ManagedPage
  }

  useEffect(() => {
    let cancelled = false
    setItems(null)
    setLoadFailed(false)
    setActionError(null)
    fetchPage(0)
      .then((body) => {
        if (cancelled) return
        setItems(body.items)
        setHasMore(Boolean(body.hasMore))
        setDeletable(body.deletable !== false)
      })
      .catch(() => !cancelled && setLoadFailed(true))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fetchPage only closes over `kind`, `query` and `base`
  }, [kind, query, attempt, base])

  async function loadMore() {
    if (!items) return
    setLoadingMore(true)
    setActionError(null)
    try {
      // Deleted rows are gone server-side too, so the rows still shown are exactly the offset; the id filter below guards any other drift.
      const body = await fetchPage(items.length)
      setItems((current) => {
        const seen = new Set((current ?? []).map((i) => i.id))
        return [...(current ?? []), ...body.items.filter((i) => !seen.has(i.id))]
      })
      setHasMore(Boolean(body.hasMore))
    } catch {
      setActionError(`Couldn't load more ${label.toLowerCase()}. Try again.`)
    } finally {
      setLoadingMore(false)
    }
  }

  async function rename(item: ManagedItem) {
    if (typeof window === "undefined") return
    const title = normalizeRenameTitle(window.prompt(`Rename "${item.title}"`, item.title), item.title)
    if (!title) return
    setActionError(null)
    try {
      const res = await fetch(`/api/doc/documents/${item.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      })
      if (!res.ok) throw new Error(String(res.status))
      const saved = (await res.json().catch(() => null)) as { title?: unknown } | null
      const nextTitle = typeof saved?.title === "string" && saved.title ? saved.title : title
      setItems((current) => current?.map((i) => (i.id === item.id ? { ...i, title: nextTitle } : i)) ?? null)
    } catch {
      setActionError(`Couldn't rename "${item.title}". Try again.`)
    }
  }

  async function remove(item: ManagedItem) {
    if (typeof window !== "undefined" && !window.confirm(`Delete "${item.title}" from your account? This can't be undone.`)) return
    setActionError(null)
    try {
      const res = await fetch(`${base}/${encodeURIComponent(kind)}?id=${item.id}`, { method: "DELETE" })
      if (!res.ok) throw new Error(String(res.status))
      setItems((current) => current?.filter((i) => i.id !== item.id) ?? null)
      onDeleted()
    } catch {
      setActionError(`Couldn't delete "${item.title}". Try again.`)
    }
  }

  const noun = label.toLowerCase()
  const search = (
    <form
      role="search"
      className="mt-1 flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        setQuery(draft.trim())
      }}
    >
      <input
        type="search"
        value={draft}
        maxLength={MAX_QUERY_LENGTH}
        onChange={(event) => {
          setDraft(event.target.value)
          // Clearing the box (or its built-in clear button) shows everything again without a submit.
          if (!event.target.value.trim() && query) setQuery("")
        }}
        placeholder={`Search ${noun} by title`}
        aria-label={`Search saved ${noun} by title`}
        className="min-w-0 flex-1 rounded border border-border bg-background px-2 py-0.5 text-xs"
      />
      <button type="submit" className="shrink-0 text-xs underline">
        Search
      </button>
    </form>
  )

  if (loadFailed) {
    return (
      <>
        {search}
        <p className="mt-1 text-xs text-muted-foreground">
          Couldn't load {noun}.{" "}
          <button type="button" className="underline" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </p>
      </>
    )
  }
  if (!items) return <>{search}<p className="mt-1 text-xs text-muted-foreground">Loading…</p></>
  return (
    <>
    {search}
    {items.length === 0 && query && (
      <p className="mt-1 text-xs text-muted-foreground">No saved {noun} match "{query}".</p>
    )}
    <ul className="mt-1 space-y-1" aria-label={`Saved ${noun}`}>
      {items.map((item) => (
        <li key={item.id} className="flex items-center justify-between gap-2 text-xs">
          {item.href ? (
            <a href={item.href} className="truncate underline">{item.title}</a>
          ) : (
            <span className="truncate">{item.title}</span>
          )}
          <a href={`${base}/${encodeURIComponent(kind)}?id=${encodeURIComponent(String(item.id))}`} download className="shrink-0 underline" aria-label={`Export ${item.title} as JSON`}>
            Export
          </a>
          {RENAMABLE_KINDS.has(kind) && (
            <button type="button" className="shrink-0 hover:underline" onClick={() => void rename(item)}>
              Rename
            </button>
          )}
          {deletable && (
            <button type="button" className="shrink-0 text-destructive hover:underline" onClick={() => void remove(item)}>
              Delete
            </button>
          )}
        </li>
      ))}
    </ul>
    {actionError && (
      <p role="alert" className="mt-1 text-xs text-destructive">
        {actionError}
      </p>
    )}
    {!deletable && (removeHint ?? REMOVE_ELSEWHERE_HINTS[kind]) && <p className="mt-1 text-xs text-muted-foreground">{removeHint ?? REMOVE_ELSEWHERE_HINTS[kind]}</p>}
    {hasMore && (
      <button type="button" className="mt-1 text-xs underline" disabled={loadingMore} onClick={() => void loadMore()}>
        {loadingMore ? "Loading…" : "Load more"}
      </button>
    )}
    </>
  )
}

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; summary: SavedDataSummary }

/**
 * Whether the loaded summary has a Manage list for `target`: the row exists,
 * has records, and (for work kinds) is one Settings can list one by one.
 */
export function hasSavedDataManageList(summary: SavedDataSummary, target: SavedDataManageTarget): boolean {
  switch (target.section) {
    case "items":
      return MANAGEABLE_KINDS.has(target.key) && summary.items.some((item) => item.key === target.key && item.count > 0)
    case "more":
      return (summary.sqlTools ?? []).some((tool) => tool.key === target.key && tool.count > 0)
    case "tools":
      return (summary.tools ?? []).some((tool) => tool.collection === target.key && tool.count > 0)
  }
}

/**
 * @param manage The page's `?manage=` value (`<section>:<key>`), which opens
 *   that Manage list once the counts load. Each distinct value is applied once,
 *   so closing the list afterwards sticks.
 */
export function SavedDataSection({ manage = null }: { manage?: string | null } = {}) {
  const { user, isLoading } = useSession()
  const signedIn = Boolean(user)
  const [state, setState] = useState<LoadState>({ status: "loading" })
  const [managing, setManaging] = useState<string | null>(null)
  /** The More saved work table whose Manage list is open, kept apart from `managing` since keys could overlap. */
  const [managingSql, setManagingSql] = useState<string | null>(null)
  /** The Tool data collection whose Manage list is open. */
  const [managingTool, setManagingTool] = useState<string | null>(null)
  /** Bumped after a restore so the counts (and any open Manage list) reload. */
  const [reloadKey, setReloadKey] = useState(0)
  /** The `manage` value already acted on, so a reload or re-render doesn't reopen a list the user closed. */
  const appliedManage = useRef<string | null>(null)
  /** Set when `manage` names a list with nothing saved, to say so instead of opening nothing silently. */
  const [manageMissing, setManageMissing] = useState(false)

  useEffect(() => {
    if (state.status !== "ready" || !manage || appliedManage.current === manage) return
    appliedManage.current = manage
    const target = parseSavedDataManageParam(manage)
    if (!target || !hasSavedDataManageList(state.summary, target)) {
      setManageMissing(true)
    } else {
      setManageMissing(false)
      if (target.section === "items") setManaging(target.key)
      else if (target.section === "more") setManagingSql(target.key)
      else setManagingTool(target.key)
    }
    document.getElementById("saved-data")?.scrollIntoView?.({ block: "start" })
  }, [state, manage])

  useEffect(() => {
    if (!signedIn) return
    let cancelled = false
    setState({ status: "loading" })
    fetch("/api/settings/saved-data")
      .then((res) => (res.ok ? (res.json() as Promise<SavedDataSummary>) : Promise.reject(new Error(String(res.status)))))
      .then((summary) => !cancelled && setState({ status: "ready", summary }))
      .catch(() => !cancelled && setState({ status: "error" }))
    return () => {
      cancelled = true
    }
  }, [signedIn, reloadKey])

  return (
    <section
      id="saved-data"
      aria-labelledby="saved-data-heading"
      className="mb-4 rounded-lg border border-border p-4"
    >
      <h4
        id="saved-data-heading"
        className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground"
      >
        <Database className="h-4 w-4" aria-hidden="true" />
        Saved to your account
      </h4>
      {isLoading ? null : !signedIn ? (
        <p className="text-sm text-muted-foreground">
          Sign in to save your documents, flows and debates to your account and use them on any device.
        </p>
      ) : state.status === "loading" ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : state.status === "error" ? (
        <p className="text-sm text-muted-foreground">Couldn't load your saved data. Try again later.</p>
      ) : (
        <>
        {manageMissing && (
          <p className="mb-2 text-xs text-muted-foreground" role="status" data-saved-data-manage-missing>
            Nothing from that tool is saved to your account yet.
          </p>
        )}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          {state.summary.items.map((item) => (
            <div key={item.key} className="col-span-2 sm:col-span-1">
              <div className="flex justify-between gap-2">
                <SavedLabel label={item.label} href={item.href} />
                <dd className="font-medium tabular-nums">
                  {MANAGEABLE_KINDS.has(item.key) && item.count > 0 && (
                    <button
                      type="button"
                      className="mr-2 text-xs font-normal underline"
                      aria-expanded={managing === item.key}
                      onClick={() => setManaging(managing === item.key ? null : item.key)}
                    >
                      {managing === item.key ? "Hide" : "Manage"}
                    </button>
                  )}
                  {item.count}
                </dd>
              </div>
              {managing === item.key && (
                <ManageKind
                  key={reloadKey}
                  kind={item.key}
                  label={item.label}
                  onDeleted={() =>
                    setState((s) =>
                      s.status === "ready"
                        ? {
                            status: "ready",
                            summary: {
                              ...s.summary,
                              total: Math.max(0, s.summary.total - 1),
                              items: s.summary.items.map((i) => (i.key === item.key ? { ...i, count: Math.max(0, i.count - 1) } : i)),
                            },
                          }
                        : s,
                    )
                  }
                />
              )}
            </div>
          ))}
        </dl>
        </>
      )}
      {state.status === "ready" && signedIn && state.summary.total > 0 && <RecentWork reloadKey={reloadKey} />}
      {state.status === "ready" && signedIn && (state.summary.sqlTools?.length ?? 0) > 0 && (
        <>
          <h5 className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            More saved work
          </h5>
          <dl aria-label="More saved work" className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            {state.summary.sqlTools?.map((tool) => (
              <div key={tool.key} className="col-span-2 sm:col-span-1">
              <div className="flex justify-between gap-2">
                <SavedLabel label={tool.label} href={tool.href} />
                <dd className="flex items-baseline gap-2">
                  {tool.count > 0 && (
                    <button
                      type="button"
                      className="text-xs underline"
                      aria-expanded={managingSql === tool.key}
                      aria-label={`${managingSql === tool.key ? "Hide" : "Manage"} saved ${tool.label.toLowerCase()}`}
                      onClick={() => setManagingSql(managingSql === tool.key ? null : tool.key)}
                    >
                      {managingSql === tool.key ? "Hide" : "Manage"}
                    </button>
                  )}
                  <span className="font-medium tabular-nums">{tool.count}</span>
                  <a
                    href={`/api/settings/saved-data?export=sql&key=${encodeURIComponent(tool.key)}`}
                    download
                    title={
                      tool.restorable
                        ? `Download your ${tool.label.toLowerCase()} as JSON; Restore from export… reads it back`
                        : `Download your ${tool.label.toLowerCase()} as JSON (a backup; Restore from export… doesn't read these back yet)`
                    }
                    aria-label={`Export ${tool.label} as JSON`}
                    className="text-xs text-muted-foreground underline hover:text-foreground"
                  >
                    Export
                  </a>
                </dd>
              </div>
              {managingSql === tool.key && (
                <ManageKind
                  key={reloadKey}
                  kind={tool.key}
                  label={tool.label}
                  base={MORE_SAVED_WORK_BASE}
                  removeHint={MORE_SAVED_WORK_REMOVE_HINTS[tool.key] ?? removeInToolHint(tool.label)}
                  onDeleted={() => {}}
                />
              )}
              </div>
            ))}
          </dl>
        </>
      )}
      {state.status === "ready" && signedIn && state.summary.total > 0 && (
        <a
          href="/api/settings/saved-data?export=all"
          download
          title="Every saved item, your More saved work, and each tool's synced data, in one file"
          className="mt-3 inline-block text-xs underline"
        >
          Export all as JSON
        </a>
      )}
      {state.status === "ready" && signedIn && (
        <a
          href="/api/settings/saved-data?export=settings"
          download
          title="Only your account settings (theme, fonts, editor and flow settings, presets…), to restore on another account"
          className={`mt-3 inline-block text-xs underline${state.summary.total > 0 ? " ml-3" : ""}`}
        >
          Export settings
        </a>
      )}
      {state.status === "ready" && signedIn && <RestoreSavedData onRestored={() => setReloadKey((k) => k + 1)} />}
      {state.status === "ready" && signedIn && (state.summary.tools?.length ?? 0) > 0 && (
        <>
          <h5 className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Tool data
          </h5>
          <dl aria-label="Tool data" className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            {state.summary.tools?.map((tool) => (
              <div key={tool.collection} className="col-span-2 sm:col-span-1">
              <div className="flex justify-between gap-2">
                <SavedLabel label={tool.label} href={tool.href} />
                <dd className="flex items-baseline gap-2">
                  {tool.count > 0 && (
                    <button
                      type="button"
                      className="text-xs underline"
                      aria-expanded={managingTool === tool.collection}
                      aria-label={`${managingTool === tool.collection ? "Hide" : "Manage"} saved ${tool.label} data`}
                      onClick={() => setManagingTool(managingTool === tool.collection ? null : tool.collection)}
                    >
                      {managingTool === tool.collection ? "Hide" : "Manage"}
                    </button>
                  )}
                  <span className="font-medium tabular-nums">{tool.count}</span>
                  <a
                    href={`/api/settings/saved-data?export=tool&collection=${encodeURIComponent(tool.collection)}`}
                    download
                    title={`Download your ${tool.label} data as JSON; Restore from export… reads it back`}
                    aria-label={`Export ${tool.label} as JSON`}
                    className="text-xs text-muted-foreground underline hover:text-foreground"
                  >
                    Export
                  </a>
                </dd>
              </div>
              {managingTool === tool.collection && (
                <ManageKind
                  key={reloadKey}
                  kind={tool.collection}
                  label={tool.label}
                  base={TOOL_DATA_BASE}
                  removeHint={removeToolDataHint(tool.label)}
                  onDeleted={() => {}}
                />
              )}
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  )
}
