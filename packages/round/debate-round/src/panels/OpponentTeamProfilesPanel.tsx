/**
 * @fileoverview Opponent Team Profiles panel — the "(b) a scouting-card/panel
 * UI" follow-up named under the "🕵️ Opponent Team Profiles" bullet in
 * TODO.md's Research Crowdsourcing Organizer Features list.
 *
 * Reads every persisted opponent team profile via `debate-round`'s
 * `buildOpponentTeamProfilesRoster` (a thin ordering helper over the
 * existing persisted store) and renders it as a scouting roster table —
 * overall record, Aff/Neg side record (flagged "notably stronger" once it
 * clears `opponent-team-profile.ts`'s threshold), and the team's most
 * commonly run argument tags and cases — reusing
 * `sync/opponent-team-profile.ts`'s existing aggregation fields directly
 * rather than introducing new scouting logic here, mirroring
 * `debate-speech-writer`'s `JudgeProfilesPanel` convention.
 *
 * Also hosts the "Log a scouted round" form: one round at a time is
 * persisted through `debate-round`'s `state/opponentRoundRecords.ts`
 * `recordOpponentRound`, which re-aggregates that team's profile from its
 * full logged history via the existing
 * `buildOpponentTeamProfile`/`saveOpponentTeamProfile`. That's the only
 * in-app way to create a profile — every roster column shown here stays
 * derived from logged rounds, never edited directly. The logged-rounds list
 * below the roster corrects a mistyped round through the same store: Edit
 * loads it back into the form (which then saves through
 * `updateOpponentRoundRecord`) and Delete removes it, both re-aggregating
 * (or removing) the affected team's profile. A row that has been edited also
 * gets an "Undo last edit" action, shown only when
 * `hasOpponentRoundRecordEditHistory` says one exists, which steps the round
 * back to its pre-edit version via `undoLastOpponentRoundRecordEdit`. A row
 * that has just been undone also gets a matching "Redo" action, shown only
 * when `hasOpponentRoundRecordRedoHistory` says one exists, which steps
 * forward again via `redoLastOpponentRoundRecordEdit` — mirroring
 * `debate-speech-writer`'s `JudgeProfilesPanel` undo/redo actions exactly.
 *
 * A "Bulk import (CSV)" section closes the "a bulk CSV import for scouted
 * rounds" follow-up named under this same bullet: a textarea accepts a CSV
 * of rounds (header row plus `teamId`/`tournamentName`/`date`/`division`/
 * `side`/`won` required columns, `argumentTags`/`caseName`/`opponentTeamId`
 * optional), parsed and persisted in one pass via
 * `debate-round`'s `state/opponentRoundRecords.ts#bulkImportOpponentRoundRecords`
 * (itself a thin composition of `sync/opponent-round-csv-import.ts`'s
 * pure `parseOpponentRoundRecordsCsv`), reporting an imported/skipped-row
 * count rather than failing the whole batch on one malformed row —
 * mirrors `debate-card-search`'s `CardScoringPanel` "Bulk import" section.
 *
 * A "Download report" button closes the "a printable/exportable scouting
 * report" follow-up named under this same bullet: it exports the whole
 * roster as a plain-text file via
 * `sync/opponent-team-profile.ts`'s `buildOpponentScoutingReportText`
 * (mirrors `debate-card-search`'s `ResearchProgressPanel` "Download report"
 * button and its anchor+Blob download pattern).
 *
 * A "Compare vs. opponent" section closes the "a side-by-side us-vs-opponent
 * comparison view" follow-up named under this same bullet: an opponent
 * picker plus a "Compare" button builds a two-column comparison of this
 * team's own round history (`state/ownRoundHistory.ts#listOwnRoundHistory`,
 * aggregated on the fly via `buildOpponentTeamProfile("self", ...)`) against
 * the chosen opponent's profile, via
 * `sync/opponent-team-profile.ts`'s `buildOpponentTeamComparison` —
 * mirrors `CoachingSessionsPanel`'s "Compare two sessions" section, plus a
 * "Download comparison" action once a comparison is built.
 *
 * Also live-updates across browser tabs: a `storage`-event listener (see
 * `flow/live-update.ts#isOpponentTeamProfilesPanelLiveUpdateStorageEvent`)
 * refreshes the roster and logged-round list whenever another tab logs,
 * edits, undoes/redoes, deletes, or bulk-imports a scouted round — closing
 * the "every other localStorage-backed panel in this repo still has no
 * cross-tab live-update mechanism" Known gap noted in `shared-flow-sync.md`,
 * for this panel. The in-progress "Log a scouted round" form draft, bulk-
 * import CSV textarea, and any built "Compare vs. opponent" comparison are
 * left untouched, matching every other closed panel's "refresh the derived
 * view, not the draft" convention.
 *
 * A `?opponent=<teamId>` deep link (`buildOpponentTeamProfileOpenHref` in
 * `state/opponentTeamProfileLinks.ts`, used by Settings → Saved data →
 * **Opponent Team Profiles** → **Manage**) outlines that team's roster row,
 * marks it `aria-current` and scrolls it into view once. Until the shared
 * tool-record sync has pulled `opponentTeamProfiles`
 * (`useToolRecordPullStatus`), a team that isn't on this device yet reads as
 * pending; once it has, a note says the team isn't here and whether the
 * account was checked.
 *
 * A `?opponentRound=<id>` deep link (`buildOpponentRoundOpenHref`, used by
 * Manage for each **Opponent round records** row) does the same for one
 * scouted round in the "Logged rounds" list, waiting on the
 * `opponentRoundRecords` pull.
 *
 * @module panels/OpponentTeamProfilesPanel
 */

"use client"

import { useEffect, useMemo, useState } from "react"
import { Badge } from "../ui/primitives/badge"
import { Button } from "../ui/primitives/button"
import { Input } from "../ui/primitives/input"
import { Label } from "../ui/primitives/label"
import { EmptyState, PanelSection, PanelShell } from "../ui/panels/panel-shell"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/primitives/select"
import { Switch } from "../ui/primitives/switch"
import { Textarea } from "../ui/primitives/textarea"
import { isOpponentTeamProfilesPanelLiveUpdateStorageEvent } from "../flow/live-update"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/primitives/table"
import { buildOpponentTeamProfilesRoster } from "../state/opponentTeamProfiles"
import { OPPONENT_ROUND_LINK_PARAM, OPPONENT_TEAM_LINK_PARAM } from "../state/opponentTeamProfileLinks"
import { useLinkedItem } from "../hooks/useLinkedItem"
import { useToolRecordPullStatus } from "../hooks/useToolRecordPullStatus"
import {
  bulkImportOpponentRoundRecords,
  deleteOpponentRoundRecord,
  findNearestOpponentTeamId,
  hasOpponentRoundRecordEditHistory,
  hasOpponentRoundRecordRedoHistory,
  listOpponentRoundRecords,
  listOpponentTeamIds,
  recordOpponentRound,
  redoLastOpponentRoundRecordEdit,
  undoLastOpponentRoundRecordEdit,
  updateOpponentRoundRecord,
  type OpponentRoundRecordEntry,
} from "../state/opponentRoundRecords"
import { parseTeamLabel } from "@debate-ai/rankings"
import { OPPONENT_ROUND_CSV_TEMPLATE } from "@debate-ai/rankings/src/sync/opponent-round-csv-import"
import {
  buildOpponentScoutingReportText,
  buildOpponentTeamComparison,
  buildOpponentTeamComparisonText,
  buildOpponentTeamProfile,
  opponentScoutingReportFilename,
  opponentTeamComparisonFilename,
  type DebateSide,
  type OpponentTeamComparison,
  type OpponentTeamProfile,
} from "@debate-ai/rankings/src/sync/opponent-team-profile"
import { listOwnRoundHistory } from "../state/ownRoundHistory"
import { parseArgumentTags } from "../round/debater-stats"

function formatFrequencyList(entries: { value: string; count: number }[]): string {
  if (entries.length === 0) return "—"
  return entries
    .slice(0, 3)
    .map((entry) => `${entry.value} (${entry.count})`)
    .join(", ")
}

type RoundDraft = {
  teamId: string
  tournamentName: string
  date: string
  division: string
  side: DebateSide
  won: boolean
  argumentTags: string
  caseName: string
  opponentTeamId: string
}

const EMPTY_DRAFT: RoundDraft = {
  teamId: "",
  tournamentName: "",
  date: "",
  division: "",
  side: "aff",
  won: false,
  argumentTags: "",
  caseName: "",
  opponentTeamId: "",
}

/** Loads an already-logged round back into the form's string-typed draft. */
function draftFromRecord(record: OpponentRoundRecordEntry): RoundDraft {
  return {
    teamId: record.teamId,
    tournamentName: record.tournamentName,
    date: record.date,
    division: record.division,
    side: record.side,
    won: record.won,
    argumentTags: (record.argumentTags ?? []).join(", "),
    caseName: record.caseName ?? "",
    opponentTeamId: record.opponentTeamId ?? "",
  }
}

/** Extracts school name from teamId (e.g., "Westlake AB" -> "Westlake"). */
function extractSchoolName(teamId: string): string {
  const parsed = parseTeamLabel(teamId)
  return parsed?.school ?? teamId
}

/** Groups profiles by school name, sorts schools alphabetically, and sorts teams within each school by roundsRecorded descending. */
function buildSchoolGroupedRoster(profiles: OpponentTeamProfile[]): Map<string, OpponentTeamProfile[]> {
  const grouped = new Map<string, OpponentTeamProfile[]>()
  for (const profile of profiles) {
    const school = extractSchoolName(profile.teamId)
    const existing = grouped.get(school) ?? []
    existing.push(profile)
    grouped.set(school, existing)
  }
  // Sort teams within each school by roundsRecorded descending, then by teamId
  for (const [school, teams] of grouped) {
    teams.sort((a, b) => {
      if (b.roundsRecorded !== a.roundsRecorded) return b.roundsRecorded - a.roundsRecorded
      return a.teamId.localeCompare(b.teamId)
    })
  }
  // Return a new Map with schools sorted alphabetically
  return new Map([...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0])))
}

/**
 * Renders the Opponent Team Profiles roster: every persisted
 * `OpponentTeamProfile` ordered by rounds recorded descending, with overall
 * and side-split records, a "notably stronger" side badge, and the team's
 * most common argument tags and cases, plus a form to log a scouted round
 * that creates or updates a profile and a list of logged rounds to delete
 * from.
 *
 * Reads localStorage on mount only (client-side), so it renders a loading
 * state during SSR/hydration rather than throwing.
 */
export function OpponentTeamProfilesPanel() {
  const [roster, setRoster] = useState<OpponentTeamProfile[] | null>(null)
  const [records, setRecords] = useState<OpponentRoundRecordEntry[]>([])
  const [draft, setDraft] = useState<RoundDraft>(EMPTY_DRAFT)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [teamFilter, setTeamFilter] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [bulkCsv, setBulkCsv] = useState("")
  const [bulkStatus, setBulkStatus] = useState<string | null>(null)
  const [compareTeamId, setCompareTeamId] = useState("")
  const [compareError, setCompareError] = useState<string | null>(null)
  const [comparison, setComparison] = useState<OpponentTeamComparison | null>(null)
  const pull = useToolRecordPullStatus("opponentTeamProfiles")
  const teamIdsOnRoster = useMemo(() => (roster === null ? null : roster.map((profile) => profile.teamId)), [roster])
  const linked = useLinkedItem<HTMLTableRowElement>(OPPONENT_TEAM_LINK_PARAM, teamIdsOnRoster, pull !== "pending")
  const roundPull = useToolRecordPullStatus("opponentRoundRecords")
  const loggedRoundIds = useMemo(
    () => (roster === null ? null : records.map((record) => record.id)),
    [roster, records],
  )
  const linkedRound = useLinkedItem<HTMLTableRowElement>(
    OPPONENT_ROUND_LINK_PARAM,
    loggedRoundIds,
    roundPull !== "pending",
  )

  useEffect(() => {
    setRoster(buildOpponentTeamProfilesRoster())
    setRecords(listOpponentRoundRecords())
  }, [])

  const refresh = () => {
    setRoster(buildOpponentTeamProfilesRoster())
    setRecords(listOpponentRoundRecords())
  }

  /**
   * Live-update this panel when another browser tab logs, edits, undoes/
   * redoes, deletes, or bulk-imports a scouted round — a `storage` event
   * never fires in the tab that made the write, only in other same-origin
   * tabs.
   */
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isOpponentTeamProfilesPanelLiveUpdateStorageEvent(event)) return
      refresh()
    }
    window.addEventListener("storage", handleStorage)
    return () => window.removeEventListener("storage", handleStorage)
  }, [])

  const handleSubmit = () => {
    const teamId = draft.teamId.trim()
    const tournamentName = draft.tournamentName.trim()
    const date = draft.date.trim()
    const division = draft.division.trim()
    if (!teamId || !tournamentName || !date || !division) {
      setError("Team ID, tournament, date, and division are all required.")
      return
    }
    const argumentTags = parseArgumentTags(draft.argumentTags)
    const caseName = draft.caseName.trim()
    const opponentTeamId = draft.opponentTeamId.trim()
    const record: OpponentRoundRecordEntry = {
      id: editingId ?? `${teamId}-${tournamentName}-${date}-${Date.now()}`,
      teamId,
      tournamentName,
      date,
      division,
      side: draft.side,
      won: draft.won,
      argumentTags: argumentTags.length > 0 ? argumentTags : undefined,
      caseName: caseName === "" ? undefined : caseName,
      opponentTeamId: opponentTeamId === "" ? undefined : opponentTeamId,
    }
    if (editingId) {
      updateOpponentRoundRecord(record)
    } else {
      recordOpponentRound(record)
    }
    setError(null)
    setEditingId(null)
    setDraft({ ...EMPTY_DRAFT, teamId, division: draft.division })
    refresh()
  }

  const handleEdit = (record: OpponentRoundRecordEntry) => {
    setDraft(draftFromRecord(record))
    setEditingId(record.id)
    setError(null)
  }

  const handleCancelEdit = () => {
    setEditingId(null)
    setDraft(EMPTY_DRAFT)
    setError(null)
  }

  const handleDelete = (id: string) => {
    deleteOpponentRoundRecord(id)
    if (editingId === id) {
      setEditingId(null)
      setDraft(EMPTY_DRAFT)
    }
    refresh()
  }

  const handleUndo = (id: string) => {
    undoLastOpponentRoundRecordEdit(id)
    if (editingId === id) {
      setEditingId(null)
      setDraft(EMPTY_DRAFT)
    }
    refresh()
  }

  const handleRedo = (id: string) => {
    redoLastOpponentRoundRecordEdit(id)
    if (editingId === id) {
      setEditingId(null)
      setDraft(EMPTY_DRAFT)
    }
    refresh()
  }

  const handleBulkImport = () => {
    if (!bulkCsv.trim()) {
      setBulkStatus("Paste a CSV of scouted rounds first.")
      return
    }
    const { importedCount, skippedCount, errors } = bulkImportOpponentRoundRecords(bulkCsv)
    const summary =
      importedCount === 0
        ? `No rounds imported.${errors.length > 0 ? ` ${errors[0]}` : ""}`
        : `Imported ${importedCount} round${importedCount === 1 ? "" : "s"}.` +
          (skippedCount > 0 ? ` Skipped ${skippedCount} row${skippedCount === 1 ? "" : "s"}: ${errors[0]}` : "")
    setBulkStatus(summary)
    if (importedCount > 0) setBulkCsv("")
    refresh()
  }

  /** Mirrors `ResearchProgressPanel.tsx`'s anchor+Blob download pattern. */
  const handleDownloadReport = () => {
    if (roster === null) return
    const text = buildOpponentScoutingReportText(roster)
    const blob = new Blob([text], { type: "text/plain" })
    const url = URL.createObjectURL(blob)

    const link = document.createElement("a")
    link.href = url
    link.download = opponentScoutingReportFilename()
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const handleCompare = () => {
    if (!compareTeamId) {
      setCompareError("Choose an opponent to compare against.")
      setComparison(null)
      return
    }
    const opponentProfile = roster?.find((profile) => profile.teamId === compareTeamId)
    if (!opponentProfile) {
      setCompareError("That opponent's profile is no longer available.")
      setComparison(null)
      return
    }
    const ownProfile = buildOpponentTeamProfile("self", listOwnRoundHistory())
    setCompareError(null)
    setComparison(buildOpponentTeamComparison(ownProfile, opponentProfile))
  }

  /** Mirrors `handleDownloadReport`'s anchor+Blob download pattern. */
  const handleDownloadComparison = () => {
    if (!comparison) return
    const text = buildOpponentTeamComparisonText(comparison)
    const blob = new Blob([text], { type: "text/plain" })
    const url = URL.createObjectURL(blob)

    const link = document.createElement("a")
    link.href = url
    link.download = opponentTeamComparisonFilename(comparison.a, comparison.b)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const normalizedFilter = teamFilter.trim().toLowerCase()
  const visibleRecords =
    normalizedFilter === ""
      ? records
      : records.filter((record) => record.teamId.toLowerCase().includes(normalizedFilter))
  const teamIds = listOpponentTeamIds()
  const nearestTeamId = visibleRecords.length === 0 ? findNearestOpponentTeamId(teamFilter) : null

  if (roster === null) {
    return <div className="p-6 text-sm text-muted-foreground">Loading opponent team profiles…</div>
  }

  return (
    <PanelShell
      title="Opponent Team Profiles"
      description="Overall record, side-record tendencies, and common arguments/cases for every opposing team with a saved scouting profile. Log a scouted round below to create or update one — every column is derived from the rounds logged for that team."
      actions={
        <Button size="sm" variant="outline" onClick={handleDownloadReport}>
          Download report
        </Button>
      }
    >
      <div className="rounded-lg border border-border p-4 space-y-3">
        <h2 className="text-sm font-medium text-foreground">
          {editingId ? "Edit logged round" : "Log a scouted round"}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="opponent-round-team-id">Team ID</Label>
            <Input
              id="opponent-round-team-id"
              value={draft.teamId}
              onChange={(e) => setDraft((prev) => ({ ...prev, teamId: e.target.value }))}
              placeholder="Westlake AB"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="opponent-round-tournament">Tournament</Label>
            <Input
              id="opponent-round-tournament"
              value={draft.tournamentName}
              onChange={(e) => setDraft((prev) => ({ ...prev, tournamentName: e.target.value }))}
              placeholder="Berkeley"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="opponent-round-date">Date</Label>
            <Input
              id="opponent-round-date"
              type="date"
              value={draft.date}
              onChange={(e) => setDraft((prev) => ({ ...prev, date: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="opponent-round-division">Division</Label>
            <Input
              id="opponent-round-division"
              value={draft.division}
              onChange={(e) => setDraft((prev) => ({ ...prev, division: e.target.value }))}
              placeholder="PF"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="opponent-round-side">Side they debated</Label>
            <Select
              value={draft.side}
              onValueChange={(value) => setDraft((prev) => ({ ...prev, side: value as DebateSide }))}
            >
              <SelectTrigger id="opponent-round-side" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="aff">Aff</SelectItem>
                <SelectItem value="neg">Neg</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="opponent-round-case">Case run (optional)</Label>
            <Input
              id="opponent-round-case"
              value={draft.caseName}
              onChange={(e) => setDraft((prev) => ({ ...prev, caseName: e.target.value }))}
              placeholder="Leave blank if not tracked"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="opponent-round-tags">Argument tags (comma-separated, optional)</Label>
            <Input
              id="opponent-round-tags"
              value={draft.argumentTags}
              onChange={(e) => setDraft((prev) => ({ ...prev, argumentTags: e.target.value }))}
              placeholder="critique, topicality"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="opponent-round-vs">Debated against (optional)</Label>
            <Input
              id="opponent-round-vs"
              value={draft.opponentTeamId}
              onChange={(e) => setDraft((prev) => ({ ...prev, opponentTeamId: e.target.value }))}
              placeholder="The other team's ID, for head-to-head lookups"
            />
          </div>
          <div className="flex items-center gap-2">
            <Switch
              id="opponent-round-won"
              checked={draft.won}
              onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, won: checked }))}
            />
            <Label htmlFor="opponent-round-won">They won this round</Label>
          </div>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex items-center gap-2">
          <Button onClick={handleSubmit}>{editingId ? "Save changes" : "Log round"}</Button>
          {editingId && (
            <Button variant="ghost" onClick={handleCancelEdit}>
              Cancel
            </Button>
          )}
        </div>
      </div>

      <PanelSection title="Bulk import (CSV)" className="rounded-lg border border-border p-4">
        <p className="text-xs text-muted-foreground">
          Paste a CSV of scouted rounds — a header row naming the columns (any order), then one
          row per round. Required columns: <code>teamId</code>, <code>tournamentName</code>,{" "}
          <code>date</code>, <code>division</code>, <code>side</code> (aff/neg), and{" "}
          <code>won</code> (true/false). Optional: <code>argumentTags</code>{" "}
          (semicolon-separated), <code>caseName</code>, <code>opponentTeamId</code>. A row that
          fails to parse is skipped and reported rather than blocking the rest of the import.
        </p>
        <Textarea
          value={bulkCsv}
          onChange={(e) => setBulkCsv(e.target.value)}
          placeholder={OPPONENT_ROUND_CSV_TEMPLATE}
          rows={6}
        />
        {bulkStatus && <p className="text-sm text-muted-foreground">{bulkStatus}</p>}
        <Button variant="outline" onClick={handleBulkImport}>
          Import rounds
        </Button>
      </PanelSection>

      {(linked.pending || linked.missing) && (
        <p
          role="status"
          className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
        >
          {linked.pending
            ? `Looking for ${linked.linkedId}'s scouting profile in your account…`
            : pull === "checked"
              ? `There's no scouting profile for ${linked.linkedId} on this device or in your account. It may have been deleted.`
              : `There's no scouting profile for ${linked.linkedId} on this device, and your account couldn't be checked (signed out or offline).`}
        </p>
      )}
      {(linkedRound.pending || linkedRound.missing) && (
        <p
          role="status"
          className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
        >
          {linkedRound.pending
            ? "Looking for the linked scouted round in your account…"
            : roundPull === "checked"
              ? "The linked scouted round isn't on this device or in your account. It may have been deleted."
              : "The linked scouted round isn't on this device, and your account couldn't be checked (signed out or offline)."}
        </p>
      )}
      {roster.length === 0 ? (
        <EmptyState
          title="No opponent team profiles yet."
          message="Log a scouted round above to build one."
        />
      ) : (
        <>
          {Array.from(buildSchoolGroupedRoster(roster).entries()).map(([school, teams]) => (
            <div key={school} className="space-y-2">
              <h3 className="text-sm font-semibold text-foreground border-b border-border pb-1">
                {school}
              </h3>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Team</TableHead>
                    <TableHead className="text-right">Rounds</TableHead>
                    <TableHead>Record</TableHead>
                    <TableHead>Side record</TableHead>
                    <TableHead>Common arguments</TableHead>
                    <TableHead>Common cases</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {teams.map((profile) => {
                    const isLinked = profile.teamId === linked.linkedId
                    return (
                      <TableRow
                        key={profile.teamId}
                        ref={isLinked ? linked.ref : undefined}
                        data-linked={isLinked || undefined}
                        aria-current={isLinked ? "true" : undefined}
                        className={isLinked ? "bg-primary/5 ring-2 ring-inset ring-primary/30" : undefined}
                      >
                        <TableCell className="font-medium">{profile.teamId}</TableCell>
                        <TableCell className="text-right">{profile.roundsRecorded}</TableCell>
                        <TableCell>
                          {profile.roundsRecorded > 0
                            ? `${profile.record.wins}-${profile.record.losses} (${Math.round(
                                profile.record.winRate * 100,
                              )}%)`
                            : "—"}
                        </TableCell>
                        <TableCell>
                          Aff {profile.sideRecord.aff.wins}-{profile.sideRecord.aff.rounds - profile.sideRecord.aff.wins}
                          {" · "}
                          Neg {profile.sideRecord.neg.wins}-{profile.sideRecord.neg.rounds - profile.sideRecord.neg.wins}
                          {profile.sideRecord.hasNotableSidePreference && (
                            <Badge variant="outline" className="ml-2">
                              stronger on {profile.sideRecord.strongerSide}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {formatFrequencyList(profile.topArgumentTags)}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {formatFrequencyList(profile.topCases)}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          ))}
        </>
      )}

      {roster.length > 0 && (
        <div className="rounded-lg border border-border p-4 space-y-3">
          <div>
            <Label>Compare vs. opponent</Label>
            <p className="text-xs text-muted-foreground">
              See your own team's record (from rounds logged in Pre-Round Briefings' "Prior
              meetings" history) side by side with a scouted opponent's.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <Label htmlFor="opponent-compare-team" className="text-xs">
                Opponent
              </Label>
              <Select value={compareTeamId} onValueChange={setCompareTeamId}>
                <SelectTrigger id="opponent-compare-team" className="w-56">
                  <SelectValue placeholder="Choose an opponent" />
                </SelectTrigger>
                <SelectContent>
                  {Array.from(buildSchoolGroupedRoster(roster).entries()).map(([school, teams]) => (
                    <div key={school}>
                      <SelectItem value="" disabled className="text-xs font-medium text-muted-foreground">
                        {school}
                      </SelectItem>
                      {teams.map((profile) => (
                        <SelectItem key={profile.teamId} value={profile.teamId}>
                          {profile.teamId}
                        </SelectItem>
                      ))}
                    </div>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button size="sm" onClick={handleCompare}>
              Compare
            </Button>
            {comparison && (
              <Button size="sm" variant="outline" onClick={handleDownloadComparison}>
                Download comparison
              </Button>
            )}
          </div>
          {compareError && <p className="text-sm text-destructive">{compareError}</p>}
          {comparison && (
            <div className="space-y-3 border-t border-border pt-3">
              <div className="grid grid-cols-2 gap-3 text-xs font-semibold text-muted-foreground">
                <span>Us ({comparison.a.teamId})</span>
                <span>{comparison.b.teamId}</span>
              </div>
              <Table>
                <TableBody>
                  <TableRow>
                    <TableCell className="text-muted-foreground">Rounds recorded</TableCell>
                    <TableCell>{comparison.a.roundsRecorded}</TableCell>
                    <TableCell>{comparison.b.roundsRecorded}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-muted-foreground">Record</TableCell>
                    <TableCell>
                      {comparison.a.roundsRecorded > 0
                        ? `${comparison.a.record.wins}-${comparison.a.record.losses} (${Math.round(comparison.a.record.winRate * 100)}%)`
                        : "—"}
                    </TableCell>
                    <TableCell>
                      {comparison.b.roundsRecorded > 0
                        ? `${comparison.b.record.wins}-${comparison.b.record.losses} (${Math.round(comparison.b.record.winRate * 100)}%)`
                        : "—"}
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-muted-foreground">Aff record</TableCell>
                    <TableCell>
                      {comparison.a.sideRecord.aff.rounds > 0
                        ? `${comparison.a.sideRecord.aff.wins}-${comparison.a.sideRecord.aff.rounds - comparison.a.sideRecord.aff.wins}`
                        : "—"}
                    </TableCell>
                    <TableCell>
                      {comparison.b.sideRecord.aff.rounds > 0
                        ? `${comparison.b.sideRecord.aff.wins}-${comparison.b.sideRecord.aff.rounds - comparison.b.sideRecord.aff.wins}`
                        : "—"}
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-muted-foreground">Neg record</TableCell>
                    <TableCell>
                      {comparison.a.sideRecord.neg.rounds > 0
                        ? `${comparison.a.sideRecord.neg.wins}-${comparison.a.sideRecord.neg.rounds - comparison.a.sideRecord.neg.wins}`
                        : "—"}
                    </TableCell>
                    <TableCell>
                      {comparison.b.sideRecord.neg.rounds > 0
                        ? `${comparison.b.sideRecord.neg.wins}-${comparison.b.sideRecord.neg.rounds - comparison.b.sideRecord.neg.wins}`
                        : "—"}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
              <div className="grid gap-2 text-sm">
                <p>
                  <span className="text-muted-foreground">Shared arguments: </span>
                  {formatFrequencyList(comparison.sharedArgumentTags)}
                </p>
                <p>
                  <span className="text-muted-foreground">Us-only arguments: </span>
                  {formatFrequencyList(comparison.aOnlyArgumentTags)}
                </p>
                <p>
                  <span className="text-muted-foreground">{comparison.b.teamId}-only arguments: </span>
                  {formatFrequencyList(comparison.bOnlyArgumentTags)}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {records.length > 0 && (
        <PanelSection
          title="Logged rounds"
          description="Editing a round rewrites it in place, keeping the version it held before the edit so it can be undone; deleting one re-derives that team's profile from whatever rounds remain, and removes the profile entirely once its last round is gone."
        >
          <div className="max-w-xs space-y-1.5">
            <Label htmlFor="opponent-round-filter">Filter by team ID</Label>
            <Input
              id="opponent-round-filter"
              list="opponent-round-filter-options"
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              placeholder="Show every team's rounds"
            />
            <datalist id="opponent-round-filter-options">
              {teamIds.map((id) => (
                <option key={id} value={id} />
              ))}
            </datalist>
          </div>
          {visibleRecords.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No logged rounds match that team ID.
              {nearestTeamId !== null && (
                <>
                  {" "}
                  Did you mean{" "}
                  <button
                    type="button"
                    className="underline underline-offset-2 hover:text-foreground"
                    onClick={() => setTeamFilter(nearestTeamId)}
                  >
                    {nearestTeamId}
                  </button>
                  ?
                </>
              )}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Team</TableHead>
                  <TableHead>Tournament</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Side</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead>Case</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleRecords.map((record) => {
                  const isLinkedRound = record.id === linkedRound.linkedId
                  return (
                  <TableRow
                    key={record.id}
                    ref={isLinkedRound ? linkedRound.ref : undefined}
                    data-linked={isLinkedRound || undefined}
                    aria-current={isLinkedRound ? "true" : undefined}
                    className={isLinkedRound ? "bg-primary/5 ring-2 ring-inset ring-primary/30" : undefined}
                  >
                    <TableCell className="font-medium">{record.teamId}</TableCell>
                    <TableCell>{record.tournamentName}</TableCell>
                    <TableCell>{record.date}</TableCell>
                    <TableCell className="uppercase">{record.side}</TableCell>
                    <TableCell>{record.won ? "Win" : "Loss"}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {record.caseName ?? "—"}
                    </TableCell>
                    <TableCell className="space-x-1 text-right">
                      {hasOpponentRoundRecordEditHistory(record.id) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleUndo(record.id)}
                          aria-label={`Undo last edit to ${record.teamId}'s ${record.tournamentName} round on ${record.date}`}
                        >
                          Undo last edit
                        </Button>
                      )}
                      {hasOpponentRoundRecordRedoHistory(record.id) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRedo(record.id)}
                          aria-label={`Redo last undone edit to ${record.teamId}'s ${record.tournamentName} round on ${record.date}`}
                        >
                          Redo
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleEdit(record)}
                        aria-label={`Edit ${record.teamId}'s ${record.tournamentName} round on ${record.date}`}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(record.id)}
                        aria-label={`Delete ${record.teamId}'s ${record.tournamentName} round on ${record.date}`}
                      >
                        Delete
                      </Button>
                    </TableCell>
                  </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </PanelSection>
      )}
    </PanelShell>
  )
}
