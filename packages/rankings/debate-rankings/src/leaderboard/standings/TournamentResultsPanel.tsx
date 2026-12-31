/**
 * @fileoverview Coaching → Tournament results (`/coaching/standings`): the
 * page that opens `saved_tournament_results`. Before it, results could be
 * logged or CSV-imported into `state/tournamentResults.ts` and synced through
 * `/api/tournament-results`, but nothing mounted either, so a result saved to
 * the account had no page to show it.
 *
 * On load it joins this browser's results with the account's
 * (`state/tournamentResultsAccount.ts`): results only the account has are
 * adopted locally, results only this browser has are uploaded, and removals
 * reach the other side. Signed out, it works on this browser's copy alone and
 * says so.
 *
 * The standings tables rank teams, schools and tournaments with the
 * tournament-points formula (`Entries × DTM × PWM × ESM`). A result whose
 * school count or prelim-win tier is unpublished is listed as unscored rather
 * than guessed. Tournament rank sums the scored team performances logged at
 * that tournament, because the source scores a performance rather than the
 * tournament itself.
 *
 * With a qualification cutoff set (`QualificationCutoffForm`, kept in the
 * account's settings), the team table also says who qualifies.
 *
 * @module leaderboard/standings/TournamentResultsPanel
 */

"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react"
import { AccountDeleteFailuresNotice } from "@debate-ai/research-evidence/src/account-sync/AccountDeleteFailuresNotice"
import type { OutroundFinish } from "../../sync/ndca-standings"
import { explainTournamentPoints } from "../../sync/ndca-standings"
import { isValidTournamentResultRecord } from "../../state/savedTournamentResults"
import { getQualificationStatuses, type QualificationStatus } from "../../state/qualificationCutoff"
import { createTournamentResultsAccount } from "../../state/tournamentResultsAccount"
import {
  buildSchoolStandingsFromStore,
  buildStandingsFromStore,
  buildTournamentStandingsFromStore,
  bulkImportTournamentResults,
  listTournamentResults,
  saveTournamentResult,
  type TournamentResultRecord,
} from "../../state/tournamentResults"
import { Button } from "../ui/primitives/button"
import { Input } from "../ui/primitives/input"
import { QualificationCutoffForm } from "./QualificationCutoffForm"
import { useQualificationCutoff } from "./useQualificationCutoff"

/** Every finish a result can record, best first, with the label the page shows. */
export const TOURNAMENT_FINISH_LABELS: ReadonlyArray<{ id: OutroundFinish; label: string }> = [
  { id: "champion", label: "Champion" },
  { id: "finalist", label: "Finalist" },
  { id: "semifinalist", label: "Semifinalist" },
  { id: "quarterfinalist", label: "Quarterfinalist" },
  { id: "octofinalist", label: "Octofinalist" },
  { id: "doubleOctofinalist", label: "Double-octofinalist" },
  { id: "tripleOctofinalist", label: "Triple-octofinalist" },
  { id: "cleared", label: "Cleared, no elim win" },
  { id: "prelims", label: "Prelims" },
]

const FINISH_LABEL = Object.fromEntries(TOURNAMENT_FINISH_LABELS.map((f) => [f.id, f.label])) as Record<OutroundFinish, string>

/** The page's own address; the account's saved-data API links each result here as `?result=<id>`. */
export const TOURNAMENT_RESULTS_PATH = "/coaching/standings"

/** Where one synced result opens: this page, with that result highlighted. */
export function buildTournamentResultOpenHref(id: string): string {
  return `${TOURNAMENT_RESULTS_PATH}?result=${encodeURIComponent(id)}`
}

const QUALIFICATION_LABEL: Record<QualificationStatus, string> = {
  qualified: "Qualified",
  tied: "Tied for the last place",
  out: "Not yet",
  unscored: "Unscored",
}

const CSV_EXAMPLE =
  "teamId,tournamentName,date,division,finish,prelimWins,prelimLosses,school,level,entries,schoolCount"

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
  school: string
  level: "high-school" | "college"
  entries: string
  schoolCount: string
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
  school: "",
  level: "high-school",
  entries: "",
  schoolCount: "",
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
    school: draft.school.trim(),
    level: draft.level,
    entries: toCount(draft.entries),
    schoolCount: toCount(draft.schoolCount),
  }
  return isValidTournamentResultRecord(record) ? record : null
}

export interface TournamentResultsPanelProps {
  /** A result id to highlight and scroll to (the page's `?result=`). */
  highlightId?: string | null
  /** The sync routes' base path, read once on mount; tests point it elsewhere. */
  endpoint?: string
  /** The settings route the qualification cutoff is saved to, read once on mount. */
  settingsEndpoint?: string
}

/** The tournament-results log, its import, and the standings it ranks. */
export function TournamentResultsPanel({
  highlightId = null,
  endpoint = "/api/tournament-results",
  settingsEndpoint = "/api/settings",
}: TournamentResultsPanelProps) {
  const qualification = useQualificationCutoff(settingsEndpoint)
  const [sync] = useState(() => createTournamentResultsAccount(endpoint))
  const [records, setRecords] = useState<TournamentResultRecord[]>([])
  const [account, setAccount] = useState<AccountState>("loading")
  const [status, setStatus] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [formError, setFormError] = useState<string | null>(null)
  const [csv, setCsv] = useState("")
  const highlightRef = useRef<HTMLLIElement | null>(null)

  const refresh = useCallback(() => setRecords(listTournamentResults()), [])

  // Join this browser's log with the account's on load, and again when retrying a removal needs it.
  useEffect(() => {
    const load = async () => {
      const loaded = await sync.load()
      if (!loaded) return
      refresh()
      setAccount(loaded.state)
      if (loaded.state !== "signed-in" || loaded.unsent.length === 0) return
      const failed = await sync.upload(loaded.unsent)
      if (failed > 0) {
        setStatus(`${failed} result${failed === 1 ? "" : "s"} from this browser couldn't be saved to your account. ${failed === 1 ? "It's" : "They're"} still here.`)
      }
    }
    refresh()
    void load()
    const stopReloading = sync.onReload(() => void load())
    return () => {
      stopReloading()
      sync.cancel()
    }
  }, [sync, refresh])

  useEffect(() => {
    if (highlightId && highlightRef.current) highlightRef.current.scrollIntoView?.({ block: "center" })
  }, [highlightId, records])

  const upload = async (added: TournamentResultRecord[]) => {
    const failed = await sync.upload(added)
    if (failed > 0) setStatus(`Saved in this browser, but ${failed} couldn't be saved to your account.`)
  }

  const onLog = async (event: FormEvent) => {
    event.preventDefault()
    const id = `${draft.teamId.trim()}-${draft.tournamentName.trim()}-${draft.date.trim()}-${Date.now()}`
    const record = draftToTournamentResult(draft, id)
    if (!record) {
      setFormError(
        "Fill in team, school, tournament, date and division, and use whole numbers for entries, schools attending and the prelim record.",
      )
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

  const onRemove = (id: string) => {
    sync.remove(id)
    refresh()
  }

  // `records` mirrors the store, so re-rank whenever it changes.
  const standings = useMemo(() => (records.length > 0 ? buildStandingsFromStore() : []), [records])
  const { cutoff } = qualification
  const qualifies = useMemo(() => (cutoff ? getQualificationStatuses(standings, cutoff) : null), [standings, cutoff])
  const schoolStandings = useMemo(() => (records.length > 0 ? buildSchoolStandingsFromStore() : []), [records])
  const tournamentStandings = useMemo(() => (records.length > 0 ? buildTournamentStandingsFromStore() : []), [records])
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

      <AccountDeleteFailuresNotice failures={sync.deleteFailures} singular="tournament result" plural="tournament results" />

      <section aria-labelledby="standings-heading" className="space-y-2">
        <h2 id="standings-heading" className="text-base font-semibold">
          Team standings
        </h2>
        <p className="text-xs text-muted-foreground">
          Points = min(entries, cap) × DTM × PWM × ESM, rounded to a whole number. Caps are 80 Policy, 100 LD and 125 PF.
          DTM is 1.0 for 1–2 schools and 2.0 for 16 or more. PWM is 0.2 for 1 win, 0.9 for 5 wins, and 1.0 for 6 or more.
          Results that need an unpublished tier stay unscored.
        </p>
        {standings.length === 0 ? (
          <p className="text-muted-foreground">Log a result to rank your teams.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left" aria-label="Standings">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 pr-2">#</th>
                  <th className="py-1 pr-2">Team</th>
                  <th className="py-1 pr-2">School</th>
                  <th className="py-1 pr-2">Points</th>
                  <th className="py-1 pr-2">Tournaments</th>
                  <th className="py-1 pr-2">Prelims</th>
                  {qualifies && <th className="py-1">Qualifies</th>}
                </tr>
              </thead>
              <tbody>
                {standings.map((s) => (
                  <tr key={s.teamId} className="border-t border-border">
                    <td className="py-1 pr-2 tabular-nums">{s.rank}</td>
                    <td className="py-1 pr-2 font-medium">{s.teamId}</td>
                    <td className="py-1 pr-2">{s.school ?? "—"}</td>
                    <td className="py-1 pr-2 tabular-nums">{s.tournamentsCounted === 0 ? "—" : s.totalPoints}</td>
                    <td className="py-1 pr-2 tabular-nums">
                      {s.tournamentsUnscored > 0
                        ? `${s.tournamentsCounted} scored, ${s.tournamentsUnscored} unscored`
                        : s.tournamentsCounted}
                    </td>
                    <td className="py-1 pr-2 tabular-nums">
                      {s.record.wins}–{s.record.losses}
                    </td>
                    {qualifies && (
                      <td className={`py-1 ${qualifies.get(s.teamId) === "qualified" ? "font-medium" : "text-muted-foreground"}`}>
                        {QUALIFICATION_LABEL[qualifies.get(s.teamId) ?? "out"]}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <QualificationCutoffForm qualification={qualification} statuses={qualifies} />
      </section>

      <section aria-labelledby="school-standings-heading" className="space-y-2">
        <h2 id="school-standings-heading" className="text-base font-semibold">
          School points
        </h2>
        <p className="text-xs text-muted-foreground">
          Each team performance adds that team&apos;s tournament points to its school. High school and college use the same multipliers.
        </p>
        {schoolStandings.length === 0 ? (
          <p className="text-muted-foreground">Log a result with a school to rank schools.</p>
        ) : (
          <table className="w-full text-left" aria-label="School points">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1 pr-2">School</th>
                <th className="py-1 pr-2">Level</th>
                <th className="py-1 pr-2">Points</th>
                <th className="py-1">Teams</th>
              </tr>
            </thead>
            <tbody>
              {schoolStandings.map((s) => (
                <tr key={`${s.level ?? ""}:${s.school}`} className="border-t border-border">
                  <td className="py-1 pr-2 font-medium">{s.school}</td>
                  <td className="py-1 pr-2">{s.level === "college" ? "College" : s.level === "high-school" ? "High school" : "—"}</td>
                  <td className="py-1 pr-2 tabular-nums">{s.tournamentsCounted === 0 ? "—" : s.totalPoints}</td>
                  <td className="py-1">{s.teams.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="tournament-standings-heading" className="space-y-2">
        <h2 id="tournament-standings-heading" className="text-base font-semibold">
          Tournament rankings
        </h2>
        <p className="text-xs text-muted-foreground">
          The source scores each team performance. A tournament&apos;s rank adds those scored points for the same name, date, division and level. Weight is capped entries × DTM when that tier is confirmed. High school and college stay separate.
        </p>
        {tournamentStandings.length === 0 ? (
          <p className="text-muted-foreground">Log a result to rank tournaments.</p>
        ) : (
          <table className="w-full text-left" aria-label="Tournament rankings">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1 pr-2">#</th>
                <th className="py-1 pr-2">Tournament</th>
                <th className="py-1 pr-2">Level</th>
                <th className="py-1 pr-2">Points</th>
                <th className="py-1 pr-2">Weight</th>
                <th className="py-1">Teams</th>
              </tr>
            </thead>
            <tbody>
              {tournamentStandings.map((s, index) => (
                <tr key={`${s.level ?? ""}:${s.tournamentName}:${s.date}:${s.division}`} className="border-t border-border">
                  <td className="py-1 pr-2 tabular-nums">{index + 1}</td>
                  <td className="py-1 pr-2 font-medium">
                    {s.tournamentName}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {s.date} · {s.division}
                      {s.resultsUnscored > 0 ? ` · ${s.resultsCounted} scored, ${s.resultsUnscored} unscored` : ""}
                    </span>
                  </td>
                  <td className="py-1 pr-2">{s.level === "college" ? "College" : s.level === "high-school" ? "High school" : "—"}</td>
                  <td className="py-1 pr-2 tabular-nums">{s.resultsCounted === 0 ? "—" : s.totalPoints}</td>
                  <td className="py-1 pr-2 tabular-nums">{s.weight ?? "—"}</td>
                  <td className="py-1">{s.teams.join(", ")}</td>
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
              const score = explainTournamentPoints(r)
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
                      {r.school ? ` · ${r.school}` : ""}
                      {r.level ? ` · ${r.level === "college" ? "College" : "High school"}` : ""}
                      {score.points == null
                        ? ` · unscored (${score.unpublished.join(", ")})`
                        : ` · ${score.points} pts · weight ${score.weight} · DTM ${score.dtm} · PWM ${score.pwm} · ESM ${score.esm}`}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => onRemove(r.id)} aria-label={`Remove ${r.teamId} at ${r.tournamentName}`}>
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
          <Field label="School">
            <Input value={draft.school} onChange={(e) => set("school")(e.target.value)} maxLength={160} />
          </Field>
          <Field label="Level">
            <select className={selectClass} value={draft.level} onChange={(e) => set("level")(e.target.value as Draft["level"])}>
              <option value="high-school">High school</option>
              <option value="college">College</option>
            </select>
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
          <Field label="Entries">
            <Input type="number" min={0} step={1} value={draft.entries} onChange={(e) => set("entries")(e.target.value)} />
          </Field>
          <Field label="Schools attending">
            <Input type="number" min={1} step={1} value={draft.schoolCount} onChange={(e) => set("schoolCount")(e.target.value)} />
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
            First line is a header: <code>{CSV_EXAMPLE}</code>. School, level, entries and school count are required to score a row. Older CSVs without those columns still import, and those rows stay unscored.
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
