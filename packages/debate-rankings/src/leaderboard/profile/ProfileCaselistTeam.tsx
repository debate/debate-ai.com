/**
 * @fileoverview The Caselist section of a team profile, under the round
 * videos: openCaselist rounds and wiki cites, modelled on openCaselist's own
 * team page.
 *
 * Layout under the Videos section: metric tiles, then **Full debates**
 * (paired Aff+Neg rounds where both sides have a Read button — stored
 * speech-doc text, the same bar as server `isStoredFullDebate`), then the
 * standard one-side caselist table. Wiki cites stay on their own tab.
 * Paired rounds that only disclose files (or both-side outlines) without
 * readable text stay in the one-side list.
 *
 * Data comes from `/api/caselist-team` (the host resolves the ranked team to
 * its caselist page). When the server has no openCaselist session, or no
 * page matches, the section falls back to {@link ProfileCaselistDocuments} —
 * the files already unpacked from the weekly bulk archives.
 *
 * A round whose opponent's page is synced too gets a "Full debate" view with
 * both sides — aff and neg round reports and speech docs, each importable;
 * a round whose opponent is not in the caselist yet says so. Caselist
 * `video` links (when openCaselist recorded one) show beside the round.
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
import { ChevronDown, ChevronRight, Copy, Download, ExternalLink, FileText, Video } from "lucide-react"
import { Badge } from "../ui/primitives/badge"
import { Button } from "../ui/primitives/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/primitives/tabs"
import { CitedArgumentBody, useRecutStore } from "./CaselistCiteCards"
import { ProfileCaselistDocuments } from "./ProfileCaselistDocuments"
import { CaselistSyncButton } from "./CaselistSyncButton"
import { StatTile } from "./StatTile"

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
  /**
   * `paired`: both sides are in the caselist; `missing`: the round names an
   * opponent whose side is not there yet; `none`: no opponent was named.
   */
  opponentStatus?: CaselistOpponentStatus
}

export type CaselistOpponentStatus = "paired" | "missing" | "none";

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
  judge?: string | null
  /** How their wiki entry names our team. */
  namedUs?: string | null
  /** Whose opponent text named the other team when the rounds were paired. */
  matchedBy?: "both" | "theirs" | "ours"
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

/** The round's opponent status, which a payload from before pairing existed leaves out. */
export function statusOf(round: CaselistTeamRound): CaselistOpponentStatus | null {
  if (round.opponentRound) return "paired";
  if (round.opponentStatus) return round.opponentStatus;
  return null;
}

/**
 * Client mirror of server `sideHasSpeechDoc`: the caselist payload only sets
 * `file` when openCaselist disclosed an opensource path (and maybe we stored it).
 * Prefer {@link hasReadableSpeechDoc} when the product needs a Read button.
 */
export function hasSpeechDoc(file: CaselistTeamFile | null | undefined): boolean {
  return Boolean(file)
}

/**
 * True when the file has a Read button: `textUrl` is set once an admin sync
 * stored the opensource doc so its text can be read inline.
 */
export function hasReadableSpeechDoc(file: CaselistTeamFile | null | undefined): boolean {
  return Boolean(file?.textUrl?.trim())
}

/**
 * Full debate = paired Aff+Neg where both sides have a Read button (stored
 * speech-doc text) — not merely disclosed files or both-side outlines.
 * Same bar as server `isStoredFullDebate` for public surfaces / FIAT open.
 */
export function isFullSpeechDocDebate(round: CaselistTeamRound): boolean {
  return (
    statusOf(round) === "paired" &&
    hasReadableSpeechDoc(round.file) &&
    hasReadableSpeechDoc(round.opponentRound?.file)
  )
}

/** openCaselist recorded a round video URL/id on this disclosure. */
export function hasCaselistRoundVideo(round: CaselistTeamRound): boolean {
  return Boolean(round.video?.trim())
}

/** Turns a caselist `video` value into an href when it looks like a URL or YouTube id. */
export function caselistVideoHref(video: string): string | null {
  const value = video.trim()
  if (!value) return null
  if (/^https?:\/\//i.test(value)) return value
  if (/^[\w-]{11}$/.test(value)) return `https://www.youtube.com/watch?v=${value}`
  if (/youtube\.com|youtu\.be/i.test(value)) return value.startsWith("http") ? value : `https://${value}`
  return null
}

/** "Emory GaYo": the school in front of the team unless the team name already has it. */
function teamLabel(school: string, team: string): string {
  return team.toLowerCase().includes(school.toLowerCase()) ? team : `${school} ${team}`.trim();
}

const MATCHED_BY: Record<NonNullable<CaselistOpponentRound["matchedBy"]>, string> = {
  both: "both teams' entries name each other",
  theirs: "their entry names this team",
  ours: "this team's entry names them",
};

/** One team's half of a full debate: who, which side, its round report and its speech doc. */
function DebateSide({
  side,
  label,
  team,
  own,
  report,
  file,
  pageUrl,
  docKey,
}: {
  side: string;
  label: string;
  team: string;
  own: boolean;
  report: string | null;
  file: CaselistTeamFile | null;
  pageUrl?: string;
  docKey: string;
}) {
  const [openDoc, setOpenDoc] = useState<string | null>(null);
  return (
    <section className="min-w-0 rounded-lg border bg-background p-3" aria-label={`${label} side`} data-testid={`debate-side-${side}`}>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <SideBadge side={side} label={label} />
        {pageUrl ? (
          <a href={pageUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-medium hover:underline">
            {team}
          </a>
        ) : (
          <span className="text-sm font-medium">{team}</span>
        )}
        {own && <span className="text-xs text-muted-foreground">(this team)</span>}
      </div>
      <div className="mb-2">
        <FileActions file={file} docKey={docKey} openDoc={openDoc} setOpenDoc={setOpenDoc} emptyLabel="No speech doc disclosed" />
      </div>
      {report ? (
        <p className="whitespace-pre-wrap text-xs text-muted-foreground">{report}</p>
      ) : (
        <p className="text-xs text-muted-foreground">No round report.</p>
      )}
      {openDoc === docKey && file?.textUrl && (
        <div className="mt-2">
          <StoredDocumentText url={file.textUrl} />
        </div>
      )}
    </section>
  );
}

/**
 * Both sides of one round side by side, aff first. A caselist team page
 * discloses one open-source file per round, not one per speech, so each side
 * shows its file and round report rather than a speech-by-speech transcript.
 */
function FullDebate({ round, school, team }: { round: CaselistTeamRound; school: string; team: string }) {
  const opponent = round.opponentRound ?? null;
  const own = {
    key: "own",
    side: round.side,
    label: round.sideLabel,
    team: teamLabel(school, team),
    own: true,
    report: round.report,
    file: round.file,
    pageUrl: undefined,
  };
  const other = opponent
    ? {
        key: "opp",
        side: opponent.side,
        label: opponent.sideLabel,
        team: teamLabel(opponent.school, opponent.team),
        own: false,
        report: opponent.report,
        file: opponent.file,
        pageUrl: opponent.pageUrl,
      }
    : null;
  const ordered = other && other.side === "A" && own.side !== "A" ? [other, own] : [own, other];
  const judge = round.judge || opponent?.judge || null;
  return (
    <div data-testid="full-debate">
      <p className="mb-2 text-xs text-muted-foreground">
        {round.tournament} · {round.roundLabel}
        {judge ? ` · Judge ${judge}` : ""}
        {opponent?.matchedBy ? ` · Matched because ${MATCHED_BY[opponent.matchedBy]}` : ""}
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        {ordered.map((entry, index) =>
          entry ? (
            <DebateSide
              key={entry.key}
              side={entry.side}
              label={entry.label}
              team={entry.team}
              own={entry.own}
              report={entry.report}
              file={entry.file}
              pageUrl={entry.pageUrl}
              docKey={`debate:${entry.key}:${round.id}`}
            />
          ) : (
            <section
              key={`missing-${index}`}
              className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground"
              data-testid="opponent-missing"
            >
              <p className="font-medium text-foreground">Opponent not in caselist yet</p>
              <p className="mt-1 text-xs">
                {round.opponent ? `${round.opponent} has not posted this round to the caselist, or their page is not synced here yet.` : "No opponent was named for this round."}{" "}
                This view fills in once their side is found.
              </p>
            </section>
          ),
        )}
      </div>
    </div>
  );
}

/** Link to the caselist-recorded round video, when openCaselist stored one. */
function RoundVideoLink({ video }: { video: string | null }) {
  if (!video?.trim()) return null
  const href = caselistVideoHref(video)
  const label = "Round video"
  if (!href) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title={video}>
        <Video className="h-3 w-3" aria-hidden />
        {label}
      </span>
    )
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
      data-testid="caselist-round-video"
    >
      <Video className="h-3 w-3" aria-hidden />
      {label}
    </a>
  )
}

/** The "Full debate" column: a both-sides chip and the button that opens the combined view. */
function FullDebateCell({ round, open, onToggle }: { round: CaselistTeamRound; open: boolean; onToggle: () => void }) {
  const status = statusOf(round);
  if (!status || status === "none") return <span className="text-xs text-muted-foreground">—</span>;
  const paired = status === "paired";
  const bothDocs = isFullSpeechDocDebate(round)
  return (
    <div className="flex flex-col items-start gap-1">
      <Badge
        variant="outline"
        className={`text-xs ${bothDocs ? "border-green-600/50 text-green-700 dark:text-green-400" : paired ? "border-amber-600/50 text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}
        data-testid="opponent-status"
      >
        {bothDocs ? "Both Reads" : paired ? "Both sides found" : "Opponent not in caselist yet"}
      </Badge>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        Full debate
      </button>
      <RoundVideoLink video={round.video} />
    </div>
  );
}

/**
 * Full debates with Read on Aff and Neg, listed above one-side caselist rows.
 * Each card opens the side-by-side view.
 */
function FullDebatesSection({
  rounds,
  school,
  team,
}: {
  rounds: CaselistTeamRound[]
  school: string
  team: string
}) {
  const roundKey = rounds.map((round) => round.id).join(",")
  const [openDebates, setOpenDebates] = useState<Set<number>>(() => new Set(rounds.map((round) => round.id)))
  useEffect(() => {
    setOpenDebates(new Set(rounds.map((round) => round.id)))
  }, [roundKey])
  const toggleDebate = (id: number) =>
    setOpenDebates((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  if (rounds.length === 0) return null

  return (
    <div className="mb-6" data-testid="full-debates-section" aria-label="Full debates">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 className="text-base font-semibold text-foreground">Full debates</h3>
        <span className="text-sm text-muted-foreground">
          {rounds.length} round{rounds.length === 1 ? "" : "s"} where both sides have a Read button
        </span>
      </div>
      <ul className="space-y-3">
        {rounds.map((round) => {
          const open = openDebates.has(round.id)
          const opponent = round.opponentRound
          return (
            <li key={round.id} className="rounded-lg border bg-card p-3" data-testid="full-debate-card">
              <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => toggleDebate(round.id)}
                  className="inline-flex items-center gap-1 text-sm font-medium hover:underline"
                >
                  {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  {round.tournament} · {round.roundLabel}
                </button>
                <SideBadge side={round.side} label={round.sideLabel} />
                {round.opponent && <span className="text-sm text-muted-foreground">vs {round.opponent}</span>}
                {opponent && (
                  <Badge variant="outline" className="text-xs border-green-600/50 text-green-700 dark:text-green-400">
                    Both Reads
                  </Badge>
                )}
                <RoundVideoLink video={round.video} />
              </div>
              {open && <FullDebate round={round} school={school} team={team} />}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Caselist-recorded round video links, when openCaselist stored them on disclosures. */
function CaselistRoundVideosSection({ rounds }: { rounds: CaselistTeamRound[] }) {
  if (rounds.length === 0) return null
  return (
    <div className="mb-6" data-testid="caselist-round-videos-section" aria-label="Caselist round videos">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 className="text-base font-semibold text-foreground">Caselist round videos</h3>
        <span className="text-sm text-muted-foreground">
          {rounds.length} openCaselist link{rounds.length === 1 ? "" : "s"} (library rounds are in Round videos above)
        </span>
      </div>
      <ul className="divide-y rounded-lg border">
        {rounds.map((round) => {
          const href = round.video ? caselistVideoHref(round.video) : null
          return (
            <li key={round.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <span className="font-medium">
                {round.tournament} · {round.roundLabel}
              </span>
              <SideBadge side={round.side} label={round.sideLabel} />
              {round.opponent && <span className="text-muted-foreground">vs {round.opponent}</span>}
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
                >
                  <Video className="h-3 w-3" aria-hidden />
                  Watch
                  <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              ) : (
                <span className="ml-auto text-xs text-muted-foreground">{round.video}</span>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** The rounds table: one row per disclosed round, with its report and files (and the opponent's, when synced). */
function RoundsTable({
  rounds,
  school,
  team,
  emptyLabel = "No rounds disclosed for this side.",
}: {
  rounds: CaselistTeamRound[]
  school: string
  team: string
  emptyLabel?: string
}) {
  const [openReports, setOpenReports] = useState<Set<number>>(new Set())
  const [openDebates, setOpenDebates] = useState<Set<number>>(new Set())
  const toggleDebate = (id: number) =>
    setOpenDebates((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const [openDoc, setOpenDoc] = useState<string | null>(null)
  const toggle = (id: number) =>
    setOpenReports((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  if (rounds.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">{emptyLabel}</p>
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
            <th className="px-3 py-2 font-medium">Full debate</th>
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
                <td className="px-3 py-2">
                  <FullDebateCell round={round} open={openDebates.has(round.id)} onToggle={() => toggleDebate(round.id)} />
                </td>
              </tr>
              {openDebates.has(round.id) && (
                <tr className="border-t bg-muted/20">
                  <td colSpan={8} className="px-3 py-3">
                    <FullDebate round={round} school={school} team={team} />
                  </td>
                </tr>
              )}
              {openText && (
                <tr className="border-t">
                  <td colSpan={8} className="px-3 py-2">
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
  const fullDebateRounds = useMemo(() => rounds.filter(isFullSpeechDocDebate), [rounds])
  const oneSideRounds = useMemo(() => rounds.filter((round) => !isFullSpeechDocDebate(round)), [rounds])
  const caselistVideoRounds = useMemo(() => rounds.filter(hasCaselistRoundVideo), [rounds])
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
  const fullDebateCount = view.rounds.filter(isFullSpeechDocDebate).length
  const bothSidesPaired = view.rounds.filter((round) => statusOf(round) === "paired").length
  const caselistVideoCount = view.rounds.filter(hasCaselistRoundVideo).length
  const oneSideCount = view.rounds.length - fullDebateCount
  const seasons = payload.seasons ?? []
  const teamName = view.team.displayName
  const schoolName = view.school?.displayName ?? school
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

      <div
        className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4"
        data-testid="caselist-round-metrics"
        aria-label="Round metrics"
      >
        <StatTile
          label="Round videos"
          value={caselistVideoCount}
          note="openCaselist links · library rounds above"
          title="Videos recorded on openCaselist disclosures. The Round videos section above lists library rounds for this team."
        />
        <StatTile
          label="Full debates"
          value={fullDebateCount}
          note="both sides' Read buttons"
          title="Paired Aff and Neg rounds where both sides have stored speech docs (Read)."
        />
        <StatTile
          label="One-side entries"
          value={oneSideCount}
          note="standard caselist rows"
          title="Disclosed rounds that are not full debates with Read on both sides."
        />
        <StatTile
          label="Open-source files"
          value={fileCount}
          note={bothSidesPaired > 0 ? `${bothSidesPaired} paired round${bothSidesPaired === 1 ? "" : "s"}` : undefined}
          title="This team's disclosed opensource documents."
        />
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
          <CaselistRoundVideosSection rounds={caselistVideoRounds} />
          <FullDebatesSection rounds={fullDebateRounds} school={schoolName} team={teamName} />
          <div data-testid="one-side-caselist-section" aria-label="One-side caselist entries">
            {(fullDebateRounds.length > 0 || caselistVideoRounds.length > 0) && (
              <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <h3 className="text-base font-semibold text-foreground">One-side caselist entries</h3>
                <span className="text-sm text-muted-foreground">
                  {oneSideRounds.length} disclosure{oneSideRounds.length === 1 ? "" : "s"} with only this team&apos;s side
                  (or without Read on both sides)
                </span>
              </div>
            )}
            <RoundsTable
              rounds={oneSideRounds}
              school={schoolName}
              team={teamName}
              emptyLabel={
                fullDebateRounds.length > 0
                  ? "No one-side-only disclosures for this side — every listed round is a full debate above."
                  : "No rounds disclosed for this side."
              }
            />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {fileCount} open-source document{fileCount === 1 ? "" : "s"} disclosed.
            {fullDebateCount > 0
              ? ` ${fullDebateCount} full debate${fullDebateCount === 1 ? "" : "s"} with Read on both sides.`
              : bothSidesPaired > 0
                ? ` ${bothSidesPaired} round${bothSidesPaired === 1 ? "" : "s"} with both sides found.`
                : ""}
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
