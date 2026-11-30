/**
 * @fileoverview The Caselist section of a team profile, under the videos: the
 * team's openCaselist page, modelled on openCaselist's own team page — a
 * rounds table (tournament, round, side, opponent, judge, round report and
 * the open-source `.docx`) and the wiki "Cites" list (argument titles that
 * expand to their cite text, parsed into cards with a "Recut" button that
 * rebuilds each abbreviated quote from its original source), both filterable
 * by side.
 *
 * Data comes from `/api/caselist-team` (the host resolves the ranked team to
 * its caselist page). When the server has no openCaselist session, or no
 * page matches, the section falls back to {@link ProfileCaselistDocuments} —
 * the files already unpacked from the weekly bulk archives.
 *
 * A team an admin synced from openCaselist (admin → Imports → "Sync team
 * from openCaselist") comes back with every season it was found in; a season
 * picker switches between them, and each stored `.docx` can be read inline.
 *
 * A `.docx` link opens the file in the in-app editor (`/import/docx`, which
 * fetches it from `/api/caselist-team/file` into My Files › Imported); a small
 * download button beside it keeps the original-file download.
 * @module leaderboard/profile/ProfileCaselistTeam
 */

"use client"

import { Fragment, useEffect, useMemo, useState } from "react"
import { ChevronDown, ChevronRight, Copy, Download, ExternalLink, FileText } from "lucide-react"
import { Badge } from "../ui/primitives/badge"
import { Button } from "../ui/primitives/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/primitives/tabs"
import { CitedArgumentBody, useRecutStore } from "./CaselistCiteCards"
import { ProfileCaselistDocuments } from "./ProfileCaselistDocuments"
import { CaselistSyncButton } from "./CaselistSyncButton"

/** One round, as `/api/caselist-team` returns it. */
export interface CaselistTeamRound {
  id: number
  side: string
  sideLabel: string
  tournament: string
  round: string
  roundLabel: string
  opponent: string | null
  judge: string | null
  report: string | null
  video: string | null
  file: CaselistTeamFile | null
  /** The other team's side of this round, when their page is synced too. */
  opponentRound?: CaselistOpponentRound | null
}

/** A disclosed open-source file; `textUrl` is set once an admin sync stored its text. */
export interface CaselistTeamFile {
  path: string
  name: string
  url: string
  stored?: boolean
  textUrl?: string
}

/** The opponent's side of a round: who they are and the speech docs they disclosed. */
export interface CaselistOpponentRound {
  roundId: number
  school: string
  team: string
  debaters: string[]
  side: string
  sideLabel: string
  report: string | null
  pageUrl: string
  file: CaselistTeamFile | null
}

/** One wiki cite entry, as `/api/caselist-team` returns it. */
export interface CaselistTeamCite {
  id: number
  roundId: number
  title: string
  cites: string
  side: string
  sideLabel: string
  tournament: string | null
  roundLabel: string
  opponent: string | null
  judge: string | null
  createdAt: string | null
}

/** One synced season of a team's caselist. */
export interface CaselistTeamSeason {
  caselist: { name: string; displayName: string; event: string | null; level: string | null; year: number }
  school: { name: string; displayName: string }
  team: { name: string; displayName: string; debaters: string[] }
  pageUrl: string
  syncedAt: number
  rounds: CaselistTeamRound[]
  cites: CaselistTeamCite[]
}

/** The `/api/caselist-team` payload. */
export interface CaselistTeamPayload {
  configured: boolean
  found: boolean
  caselist: { name: string; displayName: string; event: string | null; level: string | null; year: number } | null
  school: { name: string; displayName: string } | null
  team: { name: string; displayName: string; debaters: string[] } | null
  pageUrl: string | null
  rounds: CaselistTeamRound[]
  cites: CaselistTeamCite[]
  error?: string
  /** Read from an admin sync rather than live from openCaselist. */
  stored?: boolean
  syncedAt?: number
  /** Every synced season, newest first. */
  seasons?: CaselistTeamSeason[]
}

interface ProfileCaselistTeamProps {
  /** Rankings dataset id (`hspf`, `hsld`, `hscx`, `cpd`), which picks the caselist format. */
  dataset: string
  /** School and team name as the rankings show them. */
  school: string
  team: string
}

type SideFilter = "all" | "A" | "N"

/** The side chip, coloured like the team labels: blue aff/pro, red neg/con. */
function SideBadge({ side, label }: { side: string; label: string }) {
  if (!label) return null
  const tone =
    side === "A"
      ? "border-blue-500/50 text-blue-700 dark:text-blue-300"
      : side === "N"
        ? "border-red-500/50 text-red-700 dark:text-red-300"
        : "text-muted-foreground"
  return (
    <Badge variant="outline" className={`text-xs ${tone}`}>
      {label}
    </Badge>
  )
}

/** All / Aff / Neg chips, as on openCaselist's team page. */
function SideFilterChips({
  value,
  onChange,
  labels,
}: {
  value: SideFilter
  onChange: (value: SideFilter) => void
  labels: { A: string; N: string }
}) {
  const options: { id: SideFilter; label: string }[] = [
    { id: "all", label: "Both" },
    { id: "A", label: labels.A },
    { id: "N", label: labels.N },
  ]
  return (
    <div role="group" aria-label="Filter by side" className="flex gap-1">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
          className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
            value === option.id ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** A stored document's converted text, fetched when its row is opened. */
function StoredDocumentText({ url }: { url: string }) {
  const [state, setState] = useState<{ html: string } | { error: string } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch(url, { signal: controller.signal })
      .then(async (response) => {
        const data = (await response.json().catch(() => ({}))) as { html?: string; error?: string }
        setState(response.ok ? { html: data.html ?? "" } : { error: data.error ?? "Could not load the document." })
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ error: "Could not load the document." })
      })
    return () => controller.abort()
  }, [url])
  if (!state) return <p className="text-xs text-muted-foreground">Loading document…</p>
  if ("error" in state) return <p className="text-xs text-muted-foreground">{state.error}</p>
  if (!state.html) return <p className="text-xs text-muted-foreground">No text could be read from this file.</p>
  return (
    <div
      className="prose prose-sm max-h-[32rem] max-w-none overflow-y-auto rounded border bg-background p-3 dark:prose-invert"
      dangerouslySetInnerHTML={{ __html: state.html }}
    />
  )
}

/** The in-app editor's import route (`DocxImportReceiver`), which fetches `url` and opens it in My Files. */
const EDITOR_IMPORT_ROUTE = "/import/docx"

function isDocx(name: string): boolean {
  return /\.docx$/i.test(name)
}

/**
 * Where a disclosed `.docx` opens in the editor. The receiver only takes
 * absolute http(s) links, so the file route is resolved against this origin.
 */
export function editorHref(file: { name: string; url: string }): string {
  const origin = typeof window === "undefined" ? "" : window.location.origin
  const absolute = /^https?:\/\//i.test(file.url) ? file.url : `${origin}${file.url}`
  const params = new URLSearchParams({ url: absolute, name: file.name })
  return `${EDITOR_IMPORT_ROUTE}?${params.toString()}`
}

/** A disclosed file's editor, download and read buttons; `emptyLabel` shows when there is no file. */
function FileActions({
  file,
  docKey,
  openDoc,
  setOpenDoc,
  emptyLabel = "—",
}: {
  file: CaselistTeamFile | null
  docKey: string
  openDoc: string | null
  setOpenDoc: (key: string | null) => void
  emptyLabel?: string
}) {
  if (!file) return <span className="text-xs text-muted-foreground">{emptyLabel}</span>
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {isDocx(file.name) && (
        <a
          href={editorHref(file)}
          title={`Open ${file.name} in the editor`}
          className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted"
        >
          <FileText className="h-3 w-3" />
          .docx
        </a>
      )}
      <a
        href={file.url}
        download={file.name}
        title={isDocx(file.name) ? `Download ${file.name}` : file.name}
        aria-label={`Download ${file.name}`}
        className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted"
      >
        <Download className="h-3 w-3" />
        {!isDocx(file.name) && `.${file.name.split(".").pop()}`}
      </a>
      {file.textUrl && (
        <button
          type="button"
          aria-expanded={openDoc === docKey}
          onClick={() => setOpenDoc(openDoc === docKey ? null : docKey)}
          className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted"
        >
          <FileText className="h-3 w-3" />
          {openDoc === docKey ? "Hide" : "Read"}
        </button>
      )}
    </span>
  )
}

/** The rounds table: one row per disclosed round, with its report and files (and the opponent's, when synced). */
function RoundsTable({ rounds }: { rounds: CaselistTeamRound[] }) {
  const [openReports, setOpenReports] = useState<Set<number>>(new Set())
  const [openDoc, setOpenDoc] = useState<string | null>(null)
  const toggle = (id: number) =>
    setOpenReports((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  if (rounds.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">No rounds disclosed for this side.</p>
  }
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Tournament</th>
            <th className="px-3 py-2 font-medium">Round</th>
            <th className="px-3 py-2 font-medium">Side</th>
            <th className="hidden px-3 py-2 font-medium sm:table-cell">Opponent</th>
            <th className="hidden px-3 py-2 font-medium md:table-cell">Judge</th>
            <th className="px-3 py-2 font-medium">Round report</th>
            <th className="px-3 py-2 font-medium">Open source</th>
          </tr>
        </thead>
        <tbody>
          {rounds.map((round) => {
            const open = openReports.has(round.id)
            const openText =
              openDoc === `own:${round.id}`
                ? round.file?.textUrl
                : openDoc === `opp:${round.id}`
                  ? round.opponentRound?.file?.textUrl
                  : undefined
            return (
              <Fragment key={round.id}>
              <tr className="border-t align-top">
                <td className="px-3 py-2 font-medium">{round.tournament}</td>
                <td className="whitespace-nowrap px-3 py-2">{round.roundLabel}</td>
                <td className="px-3 py-2">
                  <SideBadge side={round.side} label={round.sideLabel} />
                </td>
                <td className="hidden px-3 py-2 sm:table-cell">{round.opponent || "—"}</td>
                <td className="hidden px-3 py-2 md:table-cell">{round.judge || "—"}</td>
                <td className="max-w-xs px-3 py-2">
                  {round.report ? (
                    <button
                      type="button"
                      onClick={() => toggle(round.id)}
                      aria-expanded={open}
                      className="flex w-full items-start gap-1 text-left text-xs text-muted-foreground hover:text-foreground"
                    >
                      {open ? (
                        <ChevronDown className="mt-0.5 h-3 w-3 shrink-0" />
                      ) : (
                        <ChevronRight className="mt-0.5 h-3 w-3 shrink-0" />
                      )}
                      <span className={open ? "whitespace-pre-wrap" : "line-clamp-2"}>{round.report}</span>
                    </button>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  <FileActions file={round.file} docKey={`own:${round.id}`} openDoc={openDoc} setOpenDoc={setOpenDoc} />
                  {round.opponentRound && (
                    <div className="mt-1.5 border-t pt-1.5" data-testid="opponent-round">
                      <div className="mb-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                        <Badge variant="outline" className="text-xs">
                          Full round
                        </Badge>
                        <a
                          href={round.opponentRound.pageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-foreground hover:underline"
                        >
                          {round.opponentRound.school} {round.opponentRound.team}
                        </a>
                        <SideBadge side={round.opponentRound.side} label={round.opponentRound.sideLabel} />
                      </div>
                      <FileActions
                        file={round.opponentRound.file}
                        docKey={`opp:${round.id}`}
                        openDoc={openDoc}
                        setOpenDoc={setOpenDoc}
                        emptyLabel="No speech doc disclosed"
                      />
                    </div>
                  )}
                </td>
              </tr>
              {openText && (
                <tr className="border-t">
                  <td colSpan={7} className="px-3 py-2">
                    <StoredDocumentText url={openText} />
                  </td>
                </tr>
              )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** The wiki cites: titles that expand to their parsed cite cards (with Recut), newest first. */
function CitesList({ cites }: { cites: CaselistTeamCite[] }) {
  const [open, setOpen] = useState<Set<number>>(new Set())
  const [copied, setCopied] = useState<number | null>(null)
  const recuts = useRecutStore()
  const allOpen = cites.length > 0 && cites.every((cite) => open.has(cite.id))
  const toggle = (id: number) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  if (cites.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">No cited arguments for this side.</p>
  }
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <button
          type="button"
          className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          onClick={() => setOpen(allOpen ? new Set() : new Set(cites.map((cite) => cite.id)))}
        >
          {allOpen ? "Collapse all" : "Expand all"}
        </button>
      </div>
      <ul className="divide-y rounded-lg border">
        {cites.map((cite) => {
          const isOpen = open.has(cite.id)
          const meta = [cite.tournament, cite.roundLabel, cite.opponent && `vs ${cite.opponent}`, cite.judge]
            .filter(Boolean)
            .join(" · ")
          return (
            <li key={cite.id} className="px-3 py-2">
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  onClick={() => toggle(cite.id)}
                  aria-expanded={isOpen}
                  className="flex min-w-0 flex-1 items-start gap-1.5 text-left"
                >
                  {isOpen ? (
                    <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  ) : (
                    <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  )}
                  <span className="min-w-0">
                    <span className="block font-medium">{cite.title}</span>
                    {meta && <span className="block text-xs text-muted-foreground">{meta}</span>}
                  </span>
                </button>
                <SideBadge side={cite.side} label={cite.sideLabel} />
                <button
                  type="button"
                  title="Copy cites"
                  aria-label={`Copy cites for ${cite.title}`}
                  className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                  onClick={() => {
                    void navigator.clipboard?.writeText(`${cite.title}\n${cite.cites}`)
                    setCopied(cite.id)
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
              {copied === cite.id && <p className="ml-6 text-xs text-muted-foreground">Copied</p>}
              {isOpen && (
                <div className="ml-6 mt-2 rounded border bg-muted/30 p-3">
                  {cite.cites.trim() ? (
                    <CitedArgumentBody argumentId={cite.id} text={cite.cites} store={recuts} />
                  ) : (
                    <p className="text-sm text-muted-foreground">No cite text.</p>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** The team's caselist page under its videos; see the module note. */
export function ProfileCaselistTeam({ dataset, school, team }: ProfileCaselistTeamProps) {
  const [payload, setPayload] = useState<CaselistTeamPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [side, setSide] = useState<SideFilter>("all")
  const [seasonIndex, setSeasonIndex] = useState(0)
  // Bumped after an admin sync, to reload past the browser's five-minute cache.
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setPayload(null)
    setSeasonIndex(0)
    const params = new URLSearchParams({ dataset, school, team })
    if (reload > 0) params.set("synced", String(reload))
    fetch(`/api/caselist-team?${params.toString()}`, { signal: controller.signal })
      .then(async (response) => (response.ok ? ((await response.json()) as CaselistTeamPayload) : null))
      .then((data) => setPayload(data))
      .catch(() => setPayload(null))
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [dataset, school, team, reload])

  // A synced team carries every season; the picker swaps which one is shown.
  const season = payload?.seasons?.[seasonIndex]
  const view = season ? { ...payload!, ...season } : payload
  const pf = view?.caselist?.event === "pf"
  const sideLabels = { A: pf ? "Pro" : "Aff", N: pf ? "Con" : "Neg" }
  const rounds = useMemo(
    () => (view?.rounds ?? []).filter((round) => side === "all" || round.side === side),
    [view, side],
  )
  const cites = useMemo(
    () => (view?.cites ?? []).filter((cite) => side === "all" || cite.side === side),
    [view, side],
  )

  if (loading) {
    return (
      <section className="mt-8">
        <h2 className="text-lg font-semibold text-foreground">Caselist</h2>
        <p className="py-6 text-center text-sm text-muted-foreground">Loading caselist…</p>
      </section>
    )
  }

  // No session on the server, or no matching page: show the archive files instead.
  const syncButton = (
    <CaselistSyncButton
      targets={[{ dataset, school, team }]}
      onSynced={() => setReload((value) => value + 1)}
      className="mt-6"
    />
  )

  if (!payload?.found || !view?.caselist || !view.team) {
    return (
      <>
        {syncButton}
        <ProfileCaselistDocuments school={school} team={team} />
      </>
    )
  }

  const fileCount = view.rounds.filter((round) => round.file).length
  const seasons = payload.seasons ?? []
  return (
    <section className="mt-8" aria-label="Caselist">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-lg font-semibold text-foreground">Caselist</h2>
        {seasons.length > 1 ? (
          <select
            aria-label="Season"
            className="h-8 rounded-md border bg-background px-2 text-sm"
            value={seasonIndex}
            onChange={(event) => setSeasonIndex(Number(event.target.value))}
          >
            {seasons.map((entry, index) => (
              <option key={`${entry.caselist.name}/${entry.team.name}`} value={index}>
                {entry.caselist.displayName} · {entry.team.displayName}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-sm text-muted-foreground">
            {view.caselist.displayName} · {view.team.displayName}
          </span>
        )}
        {view.pageUrl && (
          <a
            href={view.pageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            openCaselist page <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      <Tabs defaultValue="rounds">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="rounds">
              <FileText className="mr-1 h-3.5 w-3.5" />
              Rounds &amp; files ({view.rounds.length})
            </TabsTrigger>
            <TabsTrigger value="cites">Cited arguments ({view.cites.length})</TabsTrigger>
          </TabsList>
          <SideFilterChips value={side} onChange={setSide} labels={sideLabels} />
        </div>
        <TabsContent value="rounds">
          <RoundsTable rounds={rounds} />
          <p className="mt-2 text-xs text-muted-foreground">
            {fileCount} open-source document{fileCount === 1 ? "" : "s"} disclosed.
            {payload.stored && payload.syncedAt
              ? ` Synced from openCaselist ${new Date(payload.syncedAt * 1000).toLocaleDateString()}.`
              : ""}
          </p>
        </TabsContent>
        <TabsContent value="cites">
          <CitesList cites={cites} />
        </TabsContent>
      </Tabs>
      {payload.error && <p className="mt-2 text-xs text-muted-foreground">{payload.error}</p>}
      {syncButton}
      <div className="mt-3">
        <Button variant="outline" size="sm" asChild>
          <a
            href={`/search?caselist=1&school=${encodeURIComponent(view.school?.name ?? school)}&team=${encodeURIComponent(
              view.team.name,
            )}`}
          >
            Search these files&apos; cards
          </a>
        </Button>
      </div>
    </section>
  )
}
