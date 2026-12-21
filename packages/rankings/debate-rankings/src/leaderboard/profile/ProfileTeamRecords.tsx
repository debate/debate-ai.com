/**
 * @fileoverview Tournament-records section of a team profile: one line per
 * major tournament, most recent first, pulled from College Debate Results and
 * Tabroom via `/api/rankings/team-records`.
 *
 * Lookup failures stay inside this section so the rest of the team page still
 * renders. Sync re-reads both sources with `refresh=1`.
 * @module leaderboard/profile/ProfileTeamRecords
 */

"use client"

import { useCallback, useEffect, useState } from "react"
import { RefreshCw } from "lucide-react"
import { Button } from "../ui/primitives/button"
import { linkableUrl } from "../external-links"

/** One tournament line as the API returns it. */
export interface ProfileTeamRecordRow {
  name: string
  date: string | null
  year: number
  record: string
  source: string
  url: string | null
}

interface SourceStatus {
  source: string
  status: string
  matchedAs: string | null
  error: string | null
}

interface TeamRecordsPayload {
  sources?: SourceStatus[]
  tournaments?: ProfileTeamRecordRow[]
}

function recordsUrl(
  query: { dataset: string; school: string; team: string; teamCode?: string | null; debaters?: readonly string[] | null },
  refresh: boolean,
): string {
  const params = new URLSearchParams({
    dataset: query.dataset,
    school: query.school,
    team: query.team,
  })
  if (query.teamCode) params.set("teamCode", query.teamCode)
  if (query.debaters?.length) params.set("debaters", query.debaters.join("|"))
  if (refresh) params.set("refresh", "1")
  return `/api/rankings/team-records?${params}`
}

function sourceNote(sources: SourceStatus[] | undefined): string | null {
  if (!sources?.length) return null
  const errors = sources.filter((s) => s.status === "error" && s.error)
  if (errors.length === 0) return null
  return errors.map((s) => `${s.source === "tabroom" ? "Tabroom" : "College Debate Results"}: ${s.error}`).join(" ")
}

/**
 * @param props.dataset - Rankings dataset (`cpd`, `hscx`, `hspf`, `hsld`).
 * @param props.school - School as the team page spells it.
 * @param props.team - Team name (last names) as the team page spells it.
 */
export function ProfileTeamRecords({
  dataset,
  school,
  team,
  teamCode,
  debaters,
}: {
  dataset: string
  school: string
  team: string
  teamCode?: string | null
  debaters?: readonly string[] | null
}) {
  const [rows, setRows] = useState<ProfileTeamRecordRow[] | null>(null)
  const [sources, setSources] = useState<SourceStatus[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)

  const load = useCallback(
    async (refresh: boolean) => {
      if (refresh) setSyncing(true)
      else setLoading(true)
      setError(null)
      try {
        const response = await fetch(recordsUrl({ dataset, school, team, teamCode, debaters }, refresh), {
          cache: refresh ? "no-store" : "default",
        })
        const body = (await response.json().catch(() => ({}))) as TeamRecordsPayload & { error?: string }
        if (!response.ok) {
          setRows([])
          setSources([])
          setError(body.error || "Could not load tournament records.")
          return
        }
        const tournaments = Array.isArray(body.tournaments) ? body.tournaments : []
        setRows(tournaments)
        setSources(Array.isArray(body.sources) ? body.sources : [])
        if (!Array.isArray(body.tournaments) && !Array.isArray(body.sources)) {
          setError("Could not load tournament records.")
        }
      } catch {
        setRows([])
        setSources([])
        setError("Could not load tournament records.")
      } finally {
        setLoading(false)
        setSyncing(false)
      }
    },
    [dataset, school, team, teamCode, debaters],
  )

  useEffect(() => {
    void load(false)
  }, [load])

  const unmatched =
    !loading &&
    !error &&
    (rows?.length ?? 0) === 0 &&
    sources.some((s) => s.status === "unmatched" || s.status === "skipped")
  const note = sourceNote(sources)

  return (
    <section className="mt-6" data-testid="team-records" aria-label="Tournament records">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-foreground">Tournament records</h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void load(true)}
          disabled={loading || syncing}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} aria-hidden />
          {syncing ? "Syncing…" : "Sync"}
        </Button>
      </div>
      <p className="mb-2 text-sm text-muted-foreground">
        Major tournaments from Tabroom and College Debate Results, most recent first: prelim record, the elim round
        the team reached and any speaker awards.
      </p>
      {loading && <p className="text-sm text-muted-foreground">Loading records…</p>}
      {error && (
        <p className="text-sm text-muted-foreground" role="alert">
          {error}
        </p>
      )}
      {note && !error && (
        <p className="text-sm text-muted-foreground" role="status">
          {note}
        </p>
      )}
      {unmatched && !note && (
        <p className="text-sm text-muted-foreground">No matching team record was found for this page.</p>
      )}
      {rows && rows.length > 0 && (
        <ul className="divide-y rounded-lg border bg-card text-sm shadow-sm">
          {rows.map((row) => (
            <li
              key={`${row.source}-${row.name}-${row.date ?? row.year}`}
              className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-2"
            >
              <span className="min-w-0 text-foreground">
                {linkableUrl(row.url) ? (
                  <a href={row.url ?? undefined} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                    {row.name}
                  </a>
                ) : (
                  row.name
                )}
                {row.date && <span className="ml-2 tabular-nums text-muted-foreground">{row.date}</span>}
              </span>
              <span className="tabular-nums font-medium text-foreground">{row.record}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
