/**
 * @fileoverview Group Lessons panel — start or plan a team watch of a round
 * or lecture from Teamwork's Practice tab.
 *
 * @module panels/GroupLessonsPanel
 */

"use client"

import { useEffect, useMemo, useState } from "react"
import { CalendarDays, ChevronLeft, ChevronRight, PlayCircle } from "lucide-react"
import { Badge } from "@debate-ai/round/src/ui/primitives/badge"
import { Button } from "@debate-ai/round/src/ui/primitives/button"
import { Input } from "@debate-ai/round/src/ui/primitives/input"
import { Label } from "@debate-ai/round/src/ui/primitives/label"
import { EmptyState, PanelShell } from "@debate-ai/round/src/ui/panels/panel-shell"
import {
  buildMonthGrid,
  formatMonthLabel,
  parseIsoDate,
  shiftMonth,
  toIsoDate,
} from "../lib/team-calendar"
import {
  GROUP_WATCH_PAGE_HREF,
  buildGroupWatchOpenHref,
  countSessionsByDate,
  parseGroupWatchCreateDraft,
  sessionsOnDate,
  type GroupWatchCreateDraft,
  type GroupWatchSessionView,
  type GroupWatchVideoKind,
} from "../lib/group-watch"
import {
  GroupWatchRequestError,
  createGroupWatchSession,
  listGroupWatchSessions,
} from "../lib/group-watch-client"

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

type LibraryHit = { videoId: string; title: string; kind: GroupWatchVideoKind }

function videoTitleFromTuple(tuple: unknown[]): { videoId: string; title: string } | null {
  const videoId = typeof tuple[0] === "string" ? tuple[0] : ""
  const computed = typeof tuple[20] === "string" ? tuple[20] : ""
  const title = computed || (typeof tuple[1] === "string" ? tuple[1] : "")
  if (!videoId || !title) return null
  return { videoId, title }
}

async function searchLibrary(query: string, kind: GroupWatchVideoKind): Promise<LibraryHit[]> {
  const params = new URLSearchParams({ source: kind, limit: "8" })
  if (query.trim()) params.set("q", query.trim())
  const res = await fetch(`/api/videos?${params.toString()}`)
  if (!res.ok) return []
  const payload = (await res.json()) as { videos?: unknown[] }
  return (payload.videos ?? [])
    .map((row) => (Array.isArray(row) ? videoTitleFromTuple(row) : null))
    .filter((hit): hit is { videoId: string; title: string } => Boolean(hit))
    .map((hit) => ({ ...hit, kind }))
}

function goTo(href: string) {
  window.location.assign(href)
}

/**
 * Renders Group Lessons: start a live watch, plan one on the calendar, and
 * open a session the team already scheduled.
 */
export function GroupLessonsPanel() {
  const [sessions, setSessions] = useState<GroupWatchSessionView[] | null>(null)
  const [signedOut, setSignedOut] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** The last load failed, so the calendar may be missing sessions. */
  const [loadFailed, setLoadFailed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [kind, setKind] = useState<GroupWatchVideoKind>("lecture")
  const [query, setQuery] = useState("")
  const [hits, setHits] = useState<LibraryHit[]>([])
  const [picked, setPicked] = useState<LibraryHit | null>(null)
  const [title, setTitle] = useState("")
  const [when, setWhen] = useState<"now" | "later">("now")
  const [time, setTime] = useState("")
  const [joinCode, setJoinCode] = useState("")
  const [joinId, setJoinId] = useState("")
  const today = toIsoDate(new Date())
  const [view, setView] = useState(() => {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() }
  })
  const [selected, setSelected] = useState(today)

  const refresh = async () => {
    setLoading(true)
    try {
      const payload = await listGroupWatchSessions()
      setSessions(payload.sessions)
      setSignedOut(false)
      setLoadFailed(false)
    } catch (err) {
      if (err instanceof GroupWatchRequestError && err.status === 401) {
        setSignedOut(true)
        setSessions([])
        return
      }
      // Keep whatever is already on the calendar; a busy server is not an empty one.
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  useEffect(() => {
    let cancelled = false
    const handle = window.setTimeout(() => {
      void searchLibrary(query, kind).then((next) => {
        if (!cancelled) setHits(next)
      })
    }, 200)
    return () => {
      cancelled = true
      window.clearTimeout(handle)
    }
  }, [query, kind])

  const weeks = useMemo(() => buildMonthGrid(view.year, view.month), [view])
  const counts = useMemo(() => countSessionsByDate(sessions ?? []), [sessions])
  const daySessions = useMemo(() => sessionsOnDate(sessions ?? [], selected), [sessions, selected])
  const liveSessions = useMemo(
    () => (sessions ?? []).filter((session) => session.status === "live"),
    [sessions],
  )

  const create = async () => {
    if (!picked) {
      setError("Pick a round or lecture to watch.")
      return
    }
    const parsed = parseGroupWatchCreateDraft({
      title: title.trim() || picked.title,
      videoId: picked.videoId,
      videoTitle: picked.title,
      videoKind: picked.kind,
      start: when,
      scheduledDate: selected,
      scheduledTime: time,
    } satisfies GroupWatchCreateDraft)
    if (!parsed.ok) {
      setError(parsed.error)
      return
    }
    try {
      const { session } = await createGroupWatchSession(parsed.draft)
      setError(null)
      if (session.status === "live") {
        goTo(buildGroupWatchOpenHref(session.id, session.joinCode))
        return
      }
      // Show it even when the refresh below fails, so it isn't planned twice.
      setSessions((prev) => [session, ...(prev ?? []).filter((row) => row.id !== session.id)])
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the session.")
    }
  }

  const openSession = (session: GroupWatchSessionView) => {
    // Opening a planned session lands on the waiting page. The host starts
    // playback there once the team is present, instead of going live on click.
    goTo(buildGroupWatchOpenHref(session.id, session.joinCode))
  }

  return (
    <PanelShell
      title="Group Lessons"
      description="Watch a round or lecture with your team, talk it through while it plays, and plan the next session on the calendar."
      icon={<PlayCircle className="size-5" />}
    >
      {signedOut ? (
        <EmptyState
          title="Sign in to watch with your team."
          message="Group lessons, the watch calendar, and session chat stay with signed-in teammates. Solo video pages are unchanged."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <div className="min-w-0 space-y-4">
            <div className="rounded-lg border border-border p-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant={kind === "lecture" ? "default" : "outline"} onClick={() => setKind("lecture")}>
                  Lectures
                </Button>
                <Button type="button" variant={kind === "round" ? "default" : "outline"} onClick={() => setKind("round")}>
                  Rounds
                </Button>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="group-lesson-search">Find a {kind}</Label>
                <Input
                  id="group-lesson-search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={kind === "lecture" ? "Search lectures" : "Search rounds"}
                />
              </div>
              <ul className="max-h-48 space-y-1 overflow-auto text-sm">
                {hits.map((hit) => (
                  <li key={hit.videoId}>
                    <button
                      type="button"
                      className={`w-full rounded-md px-2 py-1.5 text-left hover:bg-muted ${picked?.videoId === hit.videoId ? "bg-muted" : ""}`}
                      onClick={() => {
                        setPicked(hit)
                        if (!title) setTitle(hit.title)
                      }}
                    >
                      {hit.title}
                    </button>
                  </li>
                ))}
                {hits.length === 0 ? <li className="px-2 py-1.5 text-muted-foreground">No {kind}s match that search.</li> : null}
              </ul>
              <div className="space-y-1.5">
                <Label htmlFor="group-lesson-title">Session title</Label>
                <Input
                  id="group-lesson-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Squad lecture night"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant={when === "now" ? "default" : "outline"} onClick={() => setWhen("now")}>
                  Start now
                </Button>
                <Button type="button" variant={when === "later" ? "default" : "outline"} onClick={() => setWhen("later")}>
                  Plan on the calendar
                </Button>
              </div>
              {when === "later" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="group-lesson-time">Time (optional)</Label>
                  <Input id="group-lesson-time" type="time" value={time} onChange={(event) => setTime(event.target.value)} />
                </div>
              ) : null}
              <Button type="button" onClick={() => void create()}>
                {when === "now" ? "Start group lesson" : "Schedule watching session"}
              </Button>
            </div>

            {liveSessions.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-sm font-medium">Live now</h3>
                {liveSessions.map((session) => (
                  <button
                    key={session.id}
                    type="button"
                    className="flex w-full items-center justify-between rounded-lg border border-border px-3 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => openSession(session)}
                  >
                    <span>
                      {session.title}
                      <span className="ml-2 text-muted-foreground">{session.videoKind}</span>
                    </span>
                    <Badge>Join</Badge>
                  </button>
                ))}
              </div>
            ) : null}

            <div className="rounded-lg border border-border p-4 space-y-3">
              <h3 className="text-sm font-medium">Join with a code</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  aria-label="Session id"
                  placeholder="Session id"
                  value={joinId}
                  onChange={(event) => setJoinId(event.target.value)}
                />
                <Input
                  aria-label="Join code"
                  placeholder="Join code"
                  value={joinCode}
                  onChange={(event) => setJoinCode(event.target.value)}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (!joinId.trim()) {
                    setError("Paste the session id from the host.")
                    return
                  }
                  goTo(buildGroupWatchOpenHref(joinId.trim(), joinCode.trim() || undefined))
                }}
              >
                Open session
              </Button>
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </div>

          <div className="min-w-0 space-y-3">
            <div className="rounded-2xl border border-border p-3">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <CalendarDays className="size-4" />
                  Watch calendar
                </div>
                <div className="flex items-center gap-1">
                  <Button variant="outline" size="icon-sm" aria-label="Previous month" onClick={() => setView((v) => shiftMonth(v.year, v.month, -1))}>
                    <ChevronLeft className="size-4" />
                  </Button>
                  <span className="min-w-28 text-center text-sm">{formatMonthLabel(view.year, view.month)}</span>
                  <Button variant="outline" size="icon-sm" aria-label="Next month" onClick={() => setView((v) => shiftMonth(v.year, v.month, 1))}>
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
                {WEEKDAYS.map((day) => (
                  <div key={day}>{day}</div>
                ))}
              </div>
              <div className="mt-1 grid grid-cols-7 gap-1">
                {weeks.flat().map((day) => {
                  const count = counts[day.iso] ?? 0
                  const isSelected = day.iso === selected
                  return (
                    <button
                      key={day.iso}
                      type="button"
                      onClick={() => {
                        setSelected(day.iso)
                        const parsed = parseIsoDate(day.iso)
                        if (parsed) setView({ year: parsed.getFullYear(), month: parsed.getMonth() })
                      }}
                      className={`relative h-9 rounded-md text-sm ${day.inMonth ? "" : "text-muted-foreground/60"} ${isSelected ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
                    >
                      {day.day}
                      {count > 0 ? <span className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-sky-500" /> : null}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="space-y-2">
              <h3 className="text-sm font-medium">
                {selected === today ? "Today" : selected}
              </h3>
              {loadFailed ? (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <p>Couldn&apos;t load your team&apos;s sessions. The server may be busy.</p>
                  <Button type="button" size="sm" variant="outline" disabled={loading} onClick={() => void refresh()}>
                    {loading ? "Trying…" : "Try again"}
                  </Button>
                </div>
              ) : null}
              {sessions === null ? (
                loadFailed ? null : <p className="text-sm text-muted-foreground">Loading sessions…</p>
              ) : daySessions.length === 0 ? (
                loadFailed ? null : (
                  <p className="text-sm text-muted-foreground">No watching sessions on this day.</p>
                )
              ) : (
                daySessions.map((session) => (
                  <button
                    key={session.id}
                    type="button"
                    className="flex w-full flex-col rounded-lg border border-border px-3 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => openSession(session)}
                  >
                    <span className="font-medium">{session.title}</span>
                    <span className="text-muted-foreground">
                      {session.videoKind} · {session.status}
                      {session.scheduledTime ? ` · ${session.scheduledTime}` : ""}
                    </span>
                  </button>
                ))
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Sessions open at {GROUP_WATCH_PAGE_HREF}/… Watching a video on its own page is unchanged.
            </p>
          </div>
        </div>
      )}
    </PanelShell>
  )
}
