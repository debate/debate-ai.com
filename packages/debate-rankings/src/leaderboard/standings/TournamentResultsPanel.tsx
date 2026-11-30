/**
 * @fileoverview Coaching → Tournament results (`/coaching/standings`): the
 * page that opens `saved_tournament_results`. Before it, results could be
 * logged or CSV-imported into `state/tournamentResults.ts` and synced through
 * `/api/tournament-results`, but nothing mounted either, so a result saved to
 * the account had no page to show it.
 *
 * On load it joins this browser's results with the account's
 * (`mergeTournamentResults`): results only the account has are adopted
 * locally, results only this browser has are uploaded. Signed out, it works
 * on this browser's copy alone and says so. A result is logged or removed,
 * never edited in place, which is why the merge can key on `id` alone.
 *
 * The standings table ranks every team in the log with the same
 * `buildStandings` / `rankStandings` scoring the package already uses, under
 * the saved custom points table (or the default).
 *
 * @module leaderboard/standings/TournamentResultsPanel
 */

"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react"
import type { OutroundFinish } from "../../sync/ndca-standings"
import { isValidTournamentResultRecord } from "../../state/savedTournamentResults"
import {
  deleteSavedTournamentResultFromAccount,
  listSavedTournamentResults,
  saveTournamentResultToAccount,
} from "../../state/tournament-results-client"
import {
  buildStandingsFromStore,
  bulkImportTournamentResults,
  deleteTournamentResult,
  listTournamentResults,
  mergeTournamentResults,
  replaceTournamentResults,
  saveTournamentResult,
  type TournamentResultRecord,
} from "../../state/tournamentResults"
import { Button } from "../ui/primitives/button"
import { Input } from "../ui/primitives/input"

/** Every finish a result can record, best first, with the label the page shows. */
export const TOURNAMENT_FINISH_LABELS: ReadonlyArray<{ id: OutroundFinish; label: string }> = [
  { id: "champion", label: "Champion" },
  { id: "finalist", label: "Finalist" },
  { id: "semifinalist", label: "Semifinalist" },
  { id: "quarterfinalist", label: "Quarterfinalist" },
  { id: "octofinalist", label: "Octofinalist" },
  { id: "doubleOctofinalist", label: "Double-octofinalist" },
  { id: "tripleOctofinalist", label: "Triple-octofinalist" },
  { id: "prelims", label: "Prelims" },
]

const FINISH_LABEL = Object.fromEntries(TOURNAMENT_FINISH_LABELS.map((f) => [f.id, f.label])) as Record<OutroundFinish, string>

/** The page's own address; Settings → Saved to your account links each result here as `?result=<id>`. */
export const TOURNAMENT_RESULTS_PATH = "/coaching/standings"

/** Where one synced result opens: this page, with that result highlighted. */
export function buildTournamentResultOpenHref(id: string): string {
  return `${TOURNAMENT_RESULTS_PATH}?result=${encodeURIComponent(id)}`
}

const CSV_EXAMPLE = "teamId,tournamentName,date,division,finish,bidLevel,prelimWins,prelimLosses"

const selectClass = "border-input h-9 w-full rounded-md border bg-transparent px-2 text-sm shadow-xs dark:bg-input/30"

type AccountState = "loading" | "signed-in" | "signed-out" | "error"

interface Draft {
  teamId: string
  tournamentName: string
  date: string
  division: string
  finish: OutroundFinish
  bidLevel: string
  prelimWins: string
  prelimLosses: string
}

const EMPTY_DRAFT: Draft = {
  teamId: "",
  tournamentName: "",
  date: "",
  division: "",
  finish: "prelims",
  bidLevel: "0",
  prelimWins: "0",
  prelimLosses: "0",
}

function toCount(value: string): number {
  const n = Number(value)
  return Number.isInteger(n) && n >= 0 ? n : Number.NaN
}

/** Turns the log form into a record, or `null` when a field is missing or not a whole number. */
export function draftToTournamentResult(draft: Draft, id: string): TournamentResultRecord | null {
  const record: TournamentResultRecord = {
    id,
    teamId: draft.teamId.trim(),
    tournamentName: draft.tournamentName.trim(),
    date: draft.date.trim(),
    division: draft.division.trim(),
    finish: draft.finish,
    bidLevel: toCount(draft.bidLevel),
    prelimWins: toCount(draft.prelimWins),
    prelimLosses: toCount(draft.prelimLosses),
  }
  return isValidTournamentResultRecord(record) ? record : null
}

export interface TournamentResultsPanelProps {
  /** A result id to highlight and scroll to (the page's `?result=`). */
  highlightId?: string | null
  /** The sync routes' base path; tests point it elsewhere. */
  endpoint?: string
}

/** The tournament-results log, its import, and the standings it ranks. */
export function TournamentResultsPanel({ highlightId = null, endpoint = "/api/tournament-results" }: TournamentResultsPanelProps) {
  const [records, setRecords] = useState<TournamentResultRecord[]>([])
  const [account, setAccount] = useState<AccountState>("loading")
  const [status, setStatus] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [formError, setFormError] = useState<string | null>(null)
  const [csv, setCsv] = useState("")
  const highlightRef = useRef<HTMLLIElement | null>(null)

  const refresh = useCallback(() => setRecords(listTournamentResults()), [])

  // Join this browser's log with the account's once, on load.
  useEffect(() => {
    let cancelled = false
    const local = listTournamentResults()
    setRecords(local)
    ;(async () => {
      try {
        const saved = await listSavedTournamentResults(endpoint)
        if (cancelled) return
        if (saved === null) {
          setAccount("signed-out")
          return
        }
        const { merged, localOnly, accountOnly } = mergeTournamentResults(local, saved, isValidTournamentResultRecord)
        if (accountOnly.length > 0) replaceTournamentResults(merged)
        setRecords(merged)
        setAccount("signed-in")
        if (localOnly.length > 0) {
          const uploads = await Promise.allSettled(localOnly.map((record) => saveTournamentResultToAccount(record, endpoint)))
          const failed = uploads.filter((u) => u.status === "rejected").length
          if (!cancelled && failed > 0) {
            setStatus(`${failed} result${failed === 1 ? "" : "s"} from this browser couldn't be saved to your account. They're still here.`)
          }
        }
      } catch {
        if (!cancelled) setAccount("error")
      }
    })()
    return () => {
      cancelled = true
    }
  }, [endpoint])

  useEffect(() => {
    if (highlightId && highlightRef.current) highlightRef.current.scrollIntoView?.({ block: "center" })
  }, [highlightId, records])

  const upload = async (added: TournamentResultRecord[]) => {
    if (account !== "signed-in" || added.length === 0) return
    const uploads = await Promise.allSettled(added.map((record) => saveTournamentResultToAccount(record, endpoint)))
    const failed = uploads.filter((u) => u.status === "rejected").length
    if (failed > 0) setStatus(`Saved in this browser, but ${failed} couldn't be saved to your account.`)
  }

  const onLog = async (event: FormEvent) => {
    event.preventDefault()
    const id = `${draft.teamId.trim()}-${draft.tournamentName.trim()}-${draft.date.trim()}-${Date.now()}`
    const record = draftToTournamentResult(draft, id)
    if (!record) {
      setFormError("Fill in team, tournament, date and division, and use whole numbers for the bid level and prelim record.")
      return
    }
    setFormError(null)
    saveTournamentResult(record)
    refresh()
    setDraft({ ...EMPTY_DRAFT, division: draft.division, date: draft.date, tournamentName: draft.tournamentName })
    setStatus(account === "signed-in" ? "Result logged and saved to your account." : "Result logged in this browser.")
    await upload([record])
  }

  const onImport = async () => {
    const before = new Set(listTournamentResults().map((r) => r.id))
    const result = bulkImportTournamentResults(csv)
    const added = listTournamentResults().filter((r) => !before.has(r.id))
    refresh()
    const skipped = result.skippedCount > 0 ? ` Skipped ${result.skippedCount}: ${result.errors.join(" ")}` : ""
    setStatus(
      result.importedCount > 0
        ? `Imported ${result.importedCount} result${result.importedCount === 1 ? "" : "s"}.${skipped}`
        : `Nothing imported.${skipped || ` ${result.errors.join(" ")}`}`,
    )
    if (result.importedCount > 0) setCsv("")
    await upload(added)
  }

  const onRemove = async (id: string) => {
    deleteTournamentResult(id)
    refresh()
    if (account !== "signed-in") return
    try {
      await deleteSavedTournamentResultFromAccount(id, endpoint)
    } catch {
      setStatus("Removed here, but it couldn't be removed from your account. Try again later.")
    }
  }

  // `records` mirrors the store, so re-rank whenever it changes.
  const standings = useMemo(() => (records.length > 0 ? buildStandingsFromStore() : []), [records])
  const sorted = useMemo(() => [...records].sort((a, b) => b.date.localeCompare(a.date)), [records])

  const set = (key: keyof Draft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }))

  return (
    <div className="space-y-6 text-sm">
      <p className="text-muted-foreground" data-testid="tournament-results-account">
        {account === "loading" && "Checking your account…"}
        {account === "signed-in" && "Results you log or import are saved to your account and follow you to every device."}
        {account === "signed-out" && "Saved in this browser only — sign in to keep your results in your account."}
        {account === "error" && "Couldn't reach your account, so this shows this browser's results only."}
      </p>

      {status && (
        <p role="status" className="rounded-md border border-border px-3 py-2">
          {status}
        </p>
      )}

      <section aria-labelledby="standings-heading" className="space-y-2">
        <h2 id="standings-heading" className="text-base font-semibold">
          Standings
        </h2>
        {standings.length === 0 ? (
          <p className="text-muted-foreground">Log a result to rank your teams.</p>
        ) : (
          <table className="w-full text-left" aria-label="Standings">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1 pr-2">#</th>
                <th className="py-1 pr-2">Team</th>
                <th className="py-1 pr-2">Points</th>
                <th className="py-1 pr-2">Tournaments</th>
                <th className="py-1">Prelims</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((s) => (
                <tr key={s.teamId} className="border-t border-border">
                  <td className="py-1 pr-2 tabular-nums">{s.rank}</td>
                  <td className="py-1 pr-2 font-medium">{s.teamId}</td>
                  <td className="py-1 pr-2 tabular-nums">{Math.round(s.totalPoints * 10) / 10}</td>
                  <td className="py-1 pr-2 tabular-nums">
                    {s.tournamentsCounted === s.tournamentsAttended
                      ? s.tournamentsAttended
                      : `${s.tournamentsCounted} of ${s.tournamentsAttended}`}
                  </td>
                  <td className="py-1 tabular-nums">
                    {s.record.wins}–{s.record.losses}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="results-heading" className="space-y-2">
        <h2 id="results-heading" className="text-base font-semibold">
          Results ({records.length})
        </h2>
        {sorted.length === 0 ? (
          <p className="text-muted-foreground">No results yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border" aria-label="Tournament results">
            {sorted.map((r) => {
              const highlighted = r.id === highlightId
              return (
                <li
                  key={r.id}
                  ref={highlighted ? highlightRef : undefined}
                  data-highlighted={highlighted || undefined}
                  className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 ${highlighted ? "bg-primary/10 ring-2 ring-primary" : ""}`}
                >
                  <div>
                    <div className="font-medium">
                      {r.teamId} · {r.tournamentName}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {r.date} · {r.division} · {FINISH_LABEL[r.finish]} · {r.prelimWins}–{r.prelimLosses}
                      {r.bidLevel > 0 ? ` · bid level ${r.bidLevel}` : ""}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => void onRemove(r.id)} aria-label={`Remove ${r.teamId} at ${r.tournamentName}`}>
                    Remove
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="log-heading" className="space-y-2">
        <h2 id="log-heading" className="text-base font-semibold">
          Log a result
        </h2>
        <form onSubmit={(e) => void onLog(e)} className="grid gap-3 sm:grid-cols-2" aria-label="Log a result">
          <Field label="Team">
            <Input value={draft.teamId} onChange={(e) => set("teamId")(e.target.value)} maxLength={160} />
          </Field>
          <Field label="Tournament">
            <Input value={draft.tournamentName} onChange={(e) => set("tournamentName")(e.target.value)} maxLength={200} />
          </Field>
          <Field label="Date">
            <Input type="date" value={draft.date} onChange={(e) => set("date")(e.target.value)} />
          </Field>
          <Field label="Division">
            <Input value={draft.division} onChange={(e) => set("division")(e.target.value)} maxLength={80} placeholder="Varsity" />
          </Field>
          <Field label="Finish">
            <select className={selectClass} value={draft.finish} onChange={(e) => set("finish")(e.target.value)}>
              {TOURNAMENT_FINISH_LABELS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Bid level">
            <Input type="number" min={0} step={1} value={draft.bidLevel} onChange={(e) => set("bidLevel")(e.target.value)} />
          </Field>
          <Field label="Prelim wins">
            <Input type="number" min={0} step={1} value={draft.prelimWins} onChange={(e) => set("prelimWins")(e.target.value)} />
          </Field>
          <Field label="Prelim losses">
            <Input type="number" min={0} step={1} value={draft.prelimLosses} onChange={(e) => set("prelimLosses")(e.target.value)} />
          </Field>
          {formError && (
            <p role="alert" className="text-destructive sm:col-span-2">
              {formError}
            </p>
          )}
          <div className="sm:col-span-2">
            <Button type="submit">Log result</Button>
          </div>
        </form>
      </section>

      <details className="rounded-md border border-border">
        <summary className="cursor-pointer px-3 py-2 font-medium">Import results from CSV</summary>
        <div className="space-y-2 px-3 pb-3">
          <p className="text-xs text-muted-foreground">
            First line is a header: <code>{CSV_EXAMPLE}</code>. The last three columns are optional.
          </p>
          <textarea
            aria-label="Results CSV"
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
            rows={5}
            className="border-input w-full rounded-md border bg-transparent p-2 font-mono text-xs dark:bg-input/30"
          />
          <Button variant="outline" onClick={() => void onImport()} disabled={csv.trim().length === 0}>
            Import
          </Button>
        </div>
      </details>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}
