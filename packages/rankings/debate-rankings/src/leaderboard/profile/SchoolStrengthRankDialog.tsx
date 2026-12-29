/**
 * @fileoverview Full program-strength ranking list behind the list icon on a
 * high school's Policy / LD / PF "last decade" and "all time" tiles: every
 * program that scored in the event over that span, loaded from
 * {@link fetchSchoolElite} (`decade` / `allTime`). Tabs switch spans; the
 * page's own school is highlighted. Mirrors the college program-strength and
 * NDT elim-rank modals.
 * @module leaderboard/profile/SchoolStrengthRankDialog
 */

"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { X } from "lucide-react"
import {
  fetchSchoolElite,
  formatProgramMomentum,
  schoolSeasonKey,
  type HsAllTimeSchool,
  type SchoolSeasonEvent,
} from "../../index"
import { Button } from "../ui/primitives/button"
import { seasonLabel } from "./programStrength"
import { schoolHref } from "./rankingProfileHelpers"

export type SchoolStrengthSpanId = "last3" | "decade" | "allTime"

export interface SchoolStrengthSpan {
  id: SchoolStrengthSpanId
  /** Card / dialog title, e.g. `Policy · last decade`. */
  label: string
  /** Tab label. */
  short: string
  /** Hover / aria context. */
  title: string
}

/** Rows shown before "Show more". */
const PAGE = 50

const EVENT_SHORT: Record<SchoolSeasonEvent, string> = {
  Policy: "Policy",
  "Lincoln-Douglas": "LD",
  "Public Forum": "PF",
}

function ownRow(rows: readonly HsAllTimeSchool[], school: string): HsAllTimeSchool | undefined {
  const key = schoolSeasonKey(school)
  return rows.find((row) => row.handle === key || schoolSeasonKey(row.school) === key || row.school === school)
}

export function SchoolStrengthRankDialog({
  school,
  event,
  spans,
  spanId,
  decadeFrom,
  last3From,
  onSpan,
  onClose,
}: {
  school: string
  event: SchoolSeasonEvent
  spans: SchoolStrengthSpan[]
  spanId: SchoolStrengthSpanId | null
  /** First year of the decade window, when known from the school-seasons ranks. */
  decadeFrom?: number
  /** First year of the last-3 window. */
  last3From?: number
  onSpan: (id: SchoolStrengthSpanId) => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState("")
  const [shown, setShown] = useState(PAGE)
  const [lists, setLists] = useState<{
    event: SchoolSeasonEvent
    last3: HsAllTimeSchool[] | null
    decade: HsAllTimeSchool[] | null
    allTime: HsAllTimeSchool[] | null
    decadeFrom?: number
    last3From?: number
  } | null>(null)
  const open = spanId !== null
  const span = spans.find((candidate) => candidate.id === spanId) ?? null

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal()
      else dialog.setAttribute("open", "")
    } else if (!open && dialog.open) {
      if (typeof dialog.close === "function") dialog.close()
      else dialog.removeAttribute("open")
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    let live = true
    fetchSchoolElite(event).then(
      (body) =>
        live &&
        setLists({
          event,
          last3: body.last3 ?? null,
          decade: body.decade ?? null,
          allTime: body.allTime ?? null,
          decadeFrom: body.decadeFrom,
          last3From: body.last3From,
        }),
      () => live && setLists({ event, last3: null, decade: null, allTime: null }),
    )
    return () => {
      live = false
    }
  }, [open, event])

  useEffect(() => setShown(PAGE), [spanId, query, event])

  const loaded = lists?.event === event ? lists : null
  const rows = useMemo(() => {
    if (!span || !loaded) return undefined
    if (span.id === "last3") return loaded.last3
    if (span.id === "decade") return loaded.decade
    return loaded.allTime
  }, [span, loaded])
  const own = rows ? ownRow(rows, school) : undefined
  const needle = query.trim().toLowerCase()
  const matches = !rows ? [] : needle ? rows.filter((row) => row.school.toLowerCase().includes(needle)) : rows
  const fromYear =
    span?.id === "last3"
      ? (last3From ?? loaded?.last3From)
      : span?.id === "decade"
        ? (decadeFrom ?? loaded?.decadeFrom)
        : undefined

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="school-strength-rank-title"
      onClose={onClose}
      onClick={(event_) => event_.target === event_.currentTarget && onClose()}
      className="m-auto w-[min(40rem,calc(100vw-2rem))] max-h-[85vh] overflow-hidden rounded-lg border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
    >
      {span && (
        <div className="flex max-h-[85vh] flex-col">
          <header className="border-b px-4 pb-3 pt-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="school-strength-rank-title" className="text-lg font-semibold">
                  {EVENT_SHORT[event]} program strength: {span.short}
                </h2>
                <p className="text-sm text-muted-foreground">
                  Every {EVENT_SHORT[event]} program that scored
                  {span.id !== "allTime" && fromYear
                    ? ` from ${seasonLabel(fromYear)} on`
                    : " of all time"}
                  , by the same program points as each school page&apos;s tiles (TOC, NDCA, Cal, Harvard, Glenbrooks and NSDA finishes,
                  plus top-100 entries and TOC qualifiers from 2015-16 on). Momentum (−9 to +9) uses a 3-year EMA of
                  yearly strength share vs all-time, 30-year and 10-year baselines.
                </p>
              </div>
              <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close">
                <X aria-hidden />
              </Button>
            </div>
            <p className="mt-2 text-sm">
              {school}:{" "}
              {own ? (
                <>
                  <span className="font-semibold tabular-nums">#{own.rank}</span>
                  {rows?.length ? <> of {rows.length}</> : null} ·{" "}
                  <span className="tabular-nums">{own.score} pts</span>
                </>
              ) : rows === undefined ? (
                "loading…"
              ) : rows === null ? (
                "ranking unavailable"
              ) : (
                "unranked in this span"
              )}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <div role="tablist" aria-label="Span" className="inline-flex rounded-md border p-0.5">
                {spans.map((candidate) => (
                  <button
                    key={candidate.id}
                    type="button"
                    role="tab"
                    aria-selected={candidate.id === span.id}
                    onClick={() => onSpan(candidate.id)}
                    className={`rounded px-3 py-1 text-sm ${candidate.id === span.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    {candidate.short}
                  </button>
                ))}
              </div>
              <input
                type="search"
                value={query}
                onChange={(event_) => setQuery(event_.target.value)}
                placeholder="Filter by school"
                aria-label="Filter by school"
                className="h-8 min-w-0 flex-1 rounded-md border bg-transparent px-2 text-sm"
              />
            </div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
            {rows === undefined ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Loading ranking…</p>
            ) : rows === null ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Ranking unavailable right now.</p>
            ) : matches.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No matches.</p>
            ) : (
              <ol className="divide-y">
                {matches.slice(0, shown).map((row) => {
                  const ownSchool = own?.handle ? row.handle === own.handle : row.school === own?.school
                  return (
                    <li
                      key={row.handle ?? row.school}
                      className={`flex items-baseline gap-3 px-2 py-1.5 ${ownSchool ? "rounded-md bg-primary/10" : ""}`}
                      data-own-school={ownSchool || undefined}
                    >
                      <span className="w-10 shrink-0 text-right text-sm font-semibold tabular-nums text-muted-foreground">
                        #{row.rank}
                      </span>
                      <Link
                        href={row.handle ? `/@${row.handle}` : schoolHref(row.school)}
                        className="min-w-0 flex-1 truncate text-sm font-medium text-foreground hover:underline underline-offset-4"
                      >
                        {row.school}
                      </Link>
                      {row.titles > 0 && (
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {row.titles} title{row.titles === 1 ? "" : "s"}
                        </span>
                      )}
                      {row.momentum && (
                        <span
                          className="shrink-0 text-xs tabular-nums text-muted-foreground"
                          title={`Momentum ${formatProgramMomentum(row.momentum.total)}`}
                          data-program-momentum
                        >
                          mom {formatProgramMomentum(row.momentum.total)}
                        </span>
                      )}
                      <span className="shrink-0 text-sm tabular-nums text-foreground">{row.score} pts</span>
                    </li>
                  )
                })}
              </ol>
            )}
            {matches.length > shown && (
              <div className="py-2 text-center">
                <Button type="button" variant="ghost" size="sm" onClick={() => setShown((count) => count + PAGE)}>
                  Show more ({matches.length - shown} left)
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </dialog>
  )
}
