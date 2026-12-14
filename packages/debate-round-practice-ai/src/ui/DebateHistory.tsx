/**
 * @fileoverview Debate history — a list of the signed-in user's past
 * Practice vs AI rounds, reachable from the bot picker.
 *
 * Not part of the upstream port: `practice_vs_ai_debates` already keeps a
 * full transcript per round (see `apps/debate-ai.com/lib/practice-vs-ai/store.ts`),
 * but nothing surfaced it, so a finished round was effectively unreadable
 * again after leaving the scorecard. This screen lists every saved round
 * (topic, opponent, result, date) and expands one in place to show its full
 * transcript, reusing the same `GET /api/vsbot/history` response instead of
 * a second per-debate fetch.
 *
 * An expanded round shows its saved **Coach debrief** above the transcript,
 * when the scorecard kept one (`DebateVsBotRecord.debrief`), and the Judge
 * feedback style its verdict was written in (`judgeFeedbackStyle`), when
 * the round was judged after that was stored, and the **Arguments chosen**
 * on the setup wizard (`DebateVsBotRecord.plan`) when the round kept them.
 *
 * Above the list, "Fallacy hints across your speeches" runs the offline
 * fallacy heuristic over the user's own speeches in the rows shown
 * (`practiceDebateUserSpeeches`); nothing extra is fetched or stored.
 *
 * A search box (topic or opponent), a result filter and a "N of M rounds" /
 * record line (`history-filter.ts`) narrow the list once it grows; the
 * fallacy summary follows the same narrowed rounds.
 *
 * An expanded round can be downloaded as a Markdown file (**Download**,
 * `history-export.ts`): the result, the judge's scores and reasons, the
 * Coach debrief, the arguments chosen and the full transcript. **Download N
 * rounds** beside the count line saves every round the list shows — after
 * the search and result filter — as one Markdown file, with a contents list
 * and the filter it was narrowed by.
 *
 * The list loads 50 rounds at a time (`listDebateHistoryPage`); while the
 * account holds older ones, **Load older rounds** under the list adds the
 * next page, and the count line says "loaded". A `?debate=` link to a round
 * that isn't on the first page asks for that one round by id
 * (`getDebateFromHistory`) and adds it at the end of the list, so a link to
 * any older round opens with one request. Only when that lookup fails does it
 * load older pages on its own (up to `DEBATE_LINK_MAX_OLDER_PAGES`) until the
 * round turns up; the status line says so when the round isn't in the
 * account or neither way found it.
 *
 * An expanded round can also be opened as a REASON doc (**Open as doc**,
 * `history-doc.ts` + `saveRoundAsDoc`): the same content is saved as a new
 * file in the user's own files (`documents`) and the editor opens on it, so
 * the transcript can be annotated and cut like any other doc. A failure says
 * why under the round; nothing is navigated to. The new doc's id is linked
 * to the round in the account (`linkRoundDoc` → `savedDocId`), so the round
 * then offers **Open saved doc** (no new file) and **Save new copy**.
 *
 * An expanded round can be removed from the account (**Remove from
 * account** → confirm → `DELETE /api/vsbot/history`). A failed removal says
 * why under the round and keeps it listed; points already earned stay.
 *
 * @module ui/DebateHistory
 */

"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { DEBATE_HISTORY_PAGE_SIZE, type DebateVsBotRecord } from "../backend/types"
import { DEFAULT_COACH_PERSONA_ID, resolveCoachPersona } from "@debate-ai/speech-writer"
import { Button } from "@debate-ai/speech-writer/src/ui/primitives/button"
import { RoundPlanView } from "./RoundPlanView"
import { DebateHistoryProgress } from "./DebateHistoryProgress"
import { FallacyFrequencySummary } from "@debate-ai/speech-writer/src/ui/FallacyFrequencySummary"
import { deleteDebateFromHistory, getDebateFromHistory, linkRoundDoc, listDebateHistoryPage, reasonDocHref, saveRoundAsDoc } from "../client"
import { practiceDebateUserSpeeches } from "./history-fallacy-speeches"
import {
  debateHistoryCollectionFilename,
  debateHistoryCollectionMarkdown,
  debateHistoryFilename,
  debateHistoryMarkdown,
} from "./history-export"
import { debateHistoryDocHtml, debateHistoryDocTitle } from "./history-doc"
import { debateLinkLookup } from "./history-link"
import {
  DEBATE_HISTORY_RESULT_OPTIONS,
  debateHistoryCountLabel,
  debateHistoryRecordLabel,
  debateHistoryResult,
  filterDebateHistory,
  tallyDebateHistory,
  toDebateHistoryResultFilter,
  type DebateHistoryResult,
  type DebateHistoryResultFilter,
} from "./history-filter"

export interface DebateHistoryProps {
  /** Where the client fetches from. Defaults to the app's `/api/vsbot`. */
  apiBaseUrl?: string
  /** Called when the user asks to return to the bot picker. */
  onBack: () => void
  /** A round to open expanded on arrival (a `?debate=` deep link). */
  initialExpandedId?: string | null
  /** Where the REASON document collection is mounted. Defaults to `/api/doc/documents`. */
  docsUrl?: string
  /** Opens a saved doc's editor link. Defaults to a full-page navigation. */
  onOpenDoc?: (href: string) => void
}

function navigateTo(href: string) {
  window.location.assign(href)
}

const RESULT_BADGES: Record<DebateHistoryResult, { label: string; className: string }> = {
  won: { label: "Won", className: "bg-green-500/15 text-green-600" },
  lost: { label: "Lost", className: "bg-red-500/15 text-red-600" },
  draw: { label: "Draw", className: "bg-yellow-500/15 text-yellow-600" },
  conceded: { label: "Conceded", className: "bg-red-500/15 text-red-600" },
  inProgress: { label: "In progress", className: "bg-muted text-muted-foreground" },
}

/** A short, colored label for a round's outcome. Empty outcome means "still in progress". */
function resultBadge(outcome: string | undefined): { label: string; className: string } {
  return RESULT_BADGES[debateHistoryResult(outcome)]
}

/**
 * The loaded rounds with an older page added after them, never showing a
 * round twice. A round the page also holds moves to the page's position, so
 * one added out of order (a linked round fetched by id) ends up where its
 * page puts it rather than above newer rounds.
 */
export function appendOlderDebates(
  current: readonly DebateVsBotRecord[],
  older: readonly DebateVsBotRecord[],
): DebateVsBotRecord[] {
  const incoming = new Set(older.map((debate) => debate.id))
  return [...current.filter((debate) => !incoming.has(debate.id)), ...older]
}

/** "1 round" / "3 rounds", for the download-all button and its notice. */
function debateHistoryRoundsLabel(count: number): string {
  return `${count} ${count === 1 ? "round" : "rounds"}`
}

function formatDate(createdAt: number): string {
  return new Date(createdAt * 1000).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  })
}

/** Shown when the browser can't save a download. */
const DOWNLOAD_FAILED = "This browser couldn't save the file. Try another browser, or use Settings → Export all."

/**
 * Saves Markdown text as a file through a temporary object URL. Returns
 * false when the browser can't make one (no `Blob` / `URL.createObjectURL`).
 */
function saveMarkdownFile(markdown: string, filename: string): boolean {
  if (typeof Blob === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return false
  }
  try {
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    return true
  } catch {
    return false
  }
}

/** The Coach debrief the scorecard kept with a round. */
function SavedDebrief({ debrief }: { debrief: NonNullable<DebateVsBotRecord["debrief"]> }) {
  const persona = resolveCoachPersona(debrief.personaId)
  return (
    <section
      aria-label="Coach debrief"
      data-testid="debate-history-debrief"
      className="mt-3 rounded-md bg-muted p-3"
    >
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-foreground">Coach debrief</h3>
        {persona.id !== DEFAULT_COACH_PERSONA_ID && (
          <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
            {persona.name} coach
          </span>
        )}
      </div>
      <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">{debrief.text}</p>
    </section>
  )
}

export function DebateHistory({
  apiBaseUrl,
  onBack,
  initialExpandedId = null,
  docsUrl,
  onOpenDoc = navigateTo,
}: DebateHistoryProps) {
  const [debates, setDebates] = useState<DebateVsBotRecord[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(initialExpandedId)
  const [query, setQuery] = useState("")
  const [resultFilter, setResultFilter] = useState<DebateHistoryResultFilter>("all")
  const shown = useMemo(
    () => filterDebateHistory(debates ?? [], { query, result: resultFilter }),
    [debates, query, resultFilter],
  )
  const recordLabel = useMemo(() => debateHistoryRecordLabel(tallyDebateHistory(debates ?? [])), [debates])
  const userSpeeches = useMemo(() => practiceDebateUserSpeeches(shown), [shown])
  const filtering = query.trim() !== "" || resultFilter !== "all"
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [removeErrors, setRemoveErrors] = useState<Record<string, string>>({})
  const [statusNotice, setStatusNotice] = useState("")
  const [downloadErrors, setDownloadErrors] = useState<Record<string, string>>({})
  const [downloadAllError, setDownloadAllError] = useState<string | null>(null)
  const [openingDocId, setOpeningDocId] = useState<string | null>(null)
  const [docErrors, setDocErrors] = useState<Record<string, string>>({})
  // Set while the account holds rounds older than the ones loaded.
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [olderError, setOlderError] = useState<string | null>(null)
  // Guards against a second request for the same cursor before
  // `loadingOlder` re-renders (the link search runs from an effect).
  const loadingOlderRef = useRef(false)
  // Older pages loaded while looking for the `?debate=` round.
  const [linkPagesLoaded, setLinkPagesLoaded] = useState(0)
  // Once the linked round has been listed, removing it later isn't "missing".
  const [linkFound, setLinkFound] = useState(false)
  // The one-round lookup, asked first when the first page lacks the linked
  // round. `failed` falls back to the page search.
  const [linkByIdState, setLinkByIdState] = useState<"idle" | "loading" | "done" | "missing" | "failed">("idle")
  const linkLookup = debateLinkLookup({
    linkedId: initialExpandedId,
    loadedIds: debates ? debates.map((debate) => debate.id) : null,
    hasOlder: nextCursor !== null,
    olderPagesLoaded: linkPagesLoaded,
  })

  /**
   * Adds the next older page. `forLink` marks a page the `?debate=` search
   * asked for: it counts toward that search's budget and isn't announced
   * (the link's own status line says what is happening).
   */
  async function loadOlder({ forLink = false }: { forLink?: boolean } = {}) {
    if (!nextCursor || loadingOlderRef.current) return
    loadingOlderRef.current = true
    setLoadingOlder(true)
    setOlderError(null)
    try {
      const page = await listDebateHistoryPage({ cursor: nextCursor }, { baseUrl: apiBaseUrl })
      setDebates((current) => appendOlderDebates(current ?? [], page.debates))
      setNextCursor(page.nextCursor ?? null)
      if (forLink) {
        setLinkPagesLoaded((pages) => pages + 1)
      } else {
        setStatusNotice(
          page.debates.length > 0
            ? `Loaded ${debateHistoryRoundsLabel(page.debates.length)} more.`
            : "No older rounds in your account.",
        )
      }
    } catch (err) {
      setOlderError(
        err instanceof Error && err.message ? err.message : "Couldn't load older rounds. Try again.",
      )
    } finally {
      loadingOlderRef.current = false
      setLoadingOlder(false)
    }
  }

  useEffect(() => {
    if (linkLookup === "found") setLinkFound(true)
  }, [linkLookup])

  // When the first page lacks the linked round and older rounds remain, ask
  // for that one round by id once. It is older than every round loaded, so it
  // goes at the end of the list; a later **Load older rounds** page that holds
  // it moves it into place. If a page listed it meanwhile, that copy stays.
  useEffect(() => {
    if (linkFound || linkLookup !== "searching" || linkByIdState !== "idle" || !initialExpandedId) return
    setLinkByIdState("loading")
    Promise.resolve()
      .then(() => getDebateFromHistory(initialExpandedId, { baseUrl: apiBaseUrl }))
      .then((debate) => {
        if (!debate) {
          setLinkByIdState("missing")
          return
        }
        setDebates((current) =>
          (current ?? []).some((item) => item.id === debate.id) ? (current ?? []) : [...(current ?? []), debate],
        )
        setLinkByIdState("done")
      })
      .catch(() => setLinkByIdState("failed"))
  }, [linkFound, linkLookup, linkByIdState, initialExpandedId, apiBaseUrl])

  // Only when the lookup failed, keep loading older pages while the linked
  // round hasn't turned up. A failed page stops the search; the error shows
  // under **Load older rounds**, and a successful retry there lets it carry on.
  useEffect(() => {
    if (linkFound || linkByIdState !== "failed" || linkLookup !== "searching" || loadingOlder || olderError) return
    void loadOlder({ forLink: true })
  }, [linkFound, linkByIdState, linkLookup, loadingOlder, olderError, nextCursor])

  function handleDownload(debate: DebateVsBotRecord) {
    if (saveMarkdownFile(debateHistoryMarkdown(debate), debateHistoryFilename(debate))) {
      setDownloadErrors(({ [debate.id]: _dropped, ...rest }) => rest)
      setStatusNotice(`Downloaded “${debate.topic}”.`)
    } else {
      setDownloadErrors((current) => ({ ...current, [debate.id]: DOWNLOAD_FAILED }))
    }
  }

  /** Opens the doc this round was already saved as (`savedDocId`), without saving another. */
  function openSavedDoc(debate: DebateVsBotRecord, docId: number) {
    if (openingDocId) return
    setDocErrors(({ [debate.id]: _dropped, ...rest }) => rest)
    setStatusNotice(`Opening the doc saved from “${debate.topic}”…`)
    onOpenDoc(reasonDocHref(docId))
  }

  /**
   * Saves the round as a new doc in the user's files, links it to the round
   * in the account (so the next visit offers **Open saved doc**), then opens
   * it in the editor. A failed link still opens the new doc: the file is
   * saved either way, and the next click would just make another.
   */
  async function handleOpenAsDoc(debate: DebateVsBotRecord) {
    if (openingDocId) return
    setOpeningDocId(debate.id)
    setDocErrors(({ [debate.id]: _dropped, ...rest }) => rest)
    try {
      const saved = await saveRoundAsDoc(
        { title: debateHistoryDocTitle(debate), html: debateHistoryDocHtml(debate) },
        { docsUrl },
      )
      const linked = await linkRoundDoc(debate.id, saved.id, { baseUrl: apiBaseUrl }).catch(() => false)
      if (linked) {
        setDebates((current) =>
          (current ?? []).map((item) => (item.id === debate.id ? { ...item, savedDocId: saved.id } : item)),
        )
      }
      setStatusNotice(`Saved “${debate.topic}” to your files. Opening it…`)
      onOpenDoc(saved.href)
    } catch (err) {
      const message = err instanceof Error && err.message ? err.message : "Couldn't save this round to your files."
      setDocErrors((current) => ({ ...current, [debate.id]: message }))
    } finally {
      setOpeningDocId(null)
    }
  }

  /** Saves every round the list shows (after the filters) as one file. */
  function handleDownloadShown() {
    if (shown.length === 0) return
    const now = Date.now()
    const markdown = debateHistoryCollectionMarkdown(shown, {
      filter: { query, result: resultFilter },
      total: debates?.length ?? shown.length,
      now,
    })
    if (saveMarkdownFile(markdown, debateHistoryCollectionFilename(now))) {
      setDownloadAllError(null)
      setStatusNotice(`Downloaded ${debateHistoryRoundsLabel(shown.length)}.`)
    } else {
      setDownloadAllError(DOWNLOAD_FAILED)
    }
  }

  async function removeDebate(debate: DebateVsBotRecord) {
    setRemovingId(debate.id)
    setRemoveErrors(({ [debate.id]: _dropped, ...rest }) => rest)
    try {
      await deleteDebateFromHistory(debate.id, { baseUrl: apiBaseUrl })
      setDebates((current) => (current ?? []).filter((item) => item.id !== debate.id))
      setExpandedId((current) => (current === debate.id ? null : current))
      setConfirmingId(null)
      setStatusNotice(`Removed “${debate.topic}” from your account.`)
    } catch (err) {
      const message = err instanceof Error && err.message ? err.message : "Couldn't remove this round. Try again."
      setRemoveErrors((current) => ({ ...current, [debate.id]: message }))
      setConfirmingId(null)
    } finally {
      setRemovingId(null)
    }
  }

  useEffect(() => {
    let cancelled = false
    listDebateHistoryPage({}, { baseUrl: apiBaseUrl })
      .then((page) => {
        if (cancelled) return
        setDebates(page.debates)
        setNextCursor(page.nextCursor ?? null)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load debate history")
      })
    return () => {
      cancelled = true
    }
  }, [apiBaseUrl])

  return (
    <div className="mx-auto max-w-3xl p-4">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-extrabold tracking-wide text-foreground">Debate History</h1>
        <Button variant="outline" onClick={onBack}>
          Back to picker
        </Button>
      </div>

      {error && <p className="text-sm text-red-500">{error}</p>}
      <p className="sr-only" role="status" aria-live="polite" data-testid="debate-history-removed">
        {statusNotice}
      </p>
      {!error && debates === null && <p className="text-sm text-muted-foreground">Loading your past debates…</p>}
      {!error && debates !== null && debates.length === 0 && !nextCursor && (
        <p className="text-sm text-muted-foreground">
          No debates yet — finish a round against an AI opponent to see it here.
        </p>
      )}

      {!error && debates !== null && debates.length > 0 && (
        <div className="mb-4 space-y-2" data-testid="debate-history-filters">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search topic or opponent"
              aria-label="Search debate history by topic or opponent"
              className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <select
              value={resultFilter}
              onChange={(event) => setResultFilter(toDebateHistoryResultFilter(event.target.value))}
              aria-label="Filter debate history by result"
              className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {DEBATE_HISTORY_RESULT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {filtering && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setQuery("")
                  setResultFilter("all")
                }}
              >
                Clear
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground" role="status" aria-live="polite" data-testid="debate-history-count">
              {debateHistoryCountLabel(shown.length, debates.length)}
              {nextCursor ? " loaded" : ""}
              {recordLabel ? ` · ${recordLabel}` : ""}
            </p>
            <Button
              variant="outline"
              size="sm"
              disabled={shown.length === 0}
              data-testid="debate-history-download-all"
              aria-label={`Download ${filtering ? "the " : ""}${debateHistoryRoundsLabel(shown.length)}${filtering ? " shown" : ""} as one Markdown file`}
              title="Save the rounds listed below — results, judge's reasons, debriefs and transcripts — as one .md file"
              onClick={handleDownloadShown}
            >
              Download {debateHistoryRoundsLabel(shown.length)}
            </Button>
          </div>
          {downloadAllError && (
            <p role="alert" className="text-sm text-red-500">
              {downloadAllError}
            </p>
          )}
        </div>
      )}

      {!error && debates !== null && debates.length > 0 && shown.length === 0 && (
        <p className="mb-4 text-sm text-muted-foreground" data-testid="debate-history-no-match">
          No rounds match these filters.
        </p>
      )}

      {!error && debates !== null && shown.length > 0 && <DebateHistoryProgress debates={shown} filtered={filtering} />}

      {!error && debates !== null && shown.length > 0 && (
        <section
          aria-labelledby="debate-history-fallacy-heading"
          className="mb-4 space-y-2 rounded-md border border-border bg-card p-3 shadow-sm"
        >
          <h2 id="debate-history-fallacy-heading" className="text-sm font-semibold text-foreground">
            Fallacy hints across your speeches
          </h2>
          <p className="text-xs text-muted-foreground">
            Counted from your own speeches in the rounds below; the opponent&apos;s speeches are left out.
          </p>
          <FallacyFrequencySummary
            speeches={userSpeeches}
            emptyMessage="None of these rounds has a speech of yours yet — send one in a round to see how often the fallacy hints fire."
          />
        </section>
      )}

      {!error && !linkFound && linkLookup !== "none" && linkLookup !== "found" && (
        <p
          role="status"
          data-testid="debate-history-link-status"
          className="mb-4 rounded-md border border-border bg-muted p-3 text-sm text-muted-foreground"
        >
          {linkLookup === "missing" || linkByIdState === "missing"
            ? "The linked round isn't in your account. It may have been removed."
            : linkByIdState !== "failed" || (linkLookup === "searching" && !olderError)
              ? "Looking for the linked round in your older rounds…"
              : linkLookup === "notLoaded" && !olderError
                ? `The linked round isn't in your newest ${debates?.length ?? 0} rounds. Use Load older rounds below to keep looking.`
                : "Couldn't finish looking for the linked round. Use Load older rounds below to try again."}
        </p>
      )}

      <div className="flex flex-col gap-3">
        {shown.map((debate) => {
          const badge = resultBadge(debate.outcome)
          const isExpanded = expandedId === debate.id
          return (
            <div
              key={debate.id}
              ref={debate.id === initialExpandedId ? (node) => node?.scrollIntoView?.({ block: "center" }) : undefined}
              className="rounded-md border border-border bg-card p-3 shadow-sm"
            >
              <button
                type="button"
                className="flex w-full items-start justify-between gap-3 text-left"
                aria-expanded={isExpanded}
                onClick={() => setExpandedId(isExpanded ? null : debate.id)}
              >
                <div>
                  <p className="font-medium text-foreground">{debate.topic}</p>
                  <p className="text-xs text-muted-foreground">
                    vs {debate.botName} · {formatDate(debate.createdAt)}
                  </p>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${badge.className}`}>
                  {badge.label}
                </span>
              </button>

              {isExpanded && debate.judgeFeedbackStyle && (
                <p className="mt-3 text-xs text-muted-foreground" data-testid="debate-history-judge-style">
                  Judged in the {resolveCoachPersona(debate.judgeFeedbackStyle).name} feedback style
                </p>
              )}
              {isExpanded && debate.debrief && <SavedDebrief debrief={debate.debrief} />}
              {isExpanded && debate.plan && (
                <div className="mt-3">
                  <RoundPlanView plan={debate.plan} botName={debate.botName} heading="Arguments chosen" />
                </div>
              )}
              {isExpanded && (
                <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
                  {debate.history.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No transcript recorded for this round.</p>
                  ) : (
                    debate.history.map((message, index) => (
                      <div key={index} className="text-sm">
                        <span className="font-semibold text-foreground">{message.sender}:</span>{" "}
                        <span className="text-muted-foreground">{message.text}</span>
                      </div>
                    ))
                  )}
                </div>
              )}
              {isExpanded && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3" data-testid="debate-history-remove">
                  {confirmingId === debate.id ? (
                    <>
                      <p className="text-sm text-foreground">Remove this round from your account? This can&apos;t be undone.</p>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={removingId === debate.id}
                        onClick={() => void removeDebate(debate)}
                      >
                        {removingId === debate.id ? "Removing…" : "Remove"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={removingId === debate.id}
                        onClick={() => setConfirmingId(null)}
                      >
                        Cancel
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Download “${debate.topic}” as a Markdown file`}
                        title="Save this round's result, judge's reasons, debrief and transcript as a .md file"
                        onClick={() => handleDownload(debate)}
                      >
                        Download
                      </Button>
                      {debate.savedDocId ? (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={openingDocId !== null}
                            data-testid="debate-history-open-saved-doc"
                            aria-label={`Open the doc saved from “${debate.topic}” in the REASON editor`}
                            title="Open the doc you saved this round as"
                            onClick={() => openSavedDoc(debate, debate.savedDocId!)}
                          >
                            Open saved doc
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={openingDocId !== null}
                            aria-busy={openingDocId === debate.id}
                            aria-label={`Save “${debate.topic}” as a new doc and open it in the REASON editor`}
                            title="Save this round to your files as another doc — for when the saved one was deleted or you want a fresh copy"
                            onClick={() => void handleOpenAsDoc(debate)}
                          >
                            {openingDocId === debate.id ? "Saving…" : "Save new copy"}
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={openingDocId !== null}
                          aria-busy={openingDocId === debate.id}
                          aria-label={`Open “${debate.topic}” as a doc in the REASON editor`}
                          title="Save this round to your files as a doc and open it in the editor"
                          onClick={() => void handleOpenAsDoc(debate)}
                        >
                          {openingDocId === debate.id ? "Saving…" : "Open as doc"}
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Remove “${debate.topic}” from your account`}
                        onClick={() => setConfirmingId(debate.id)}
                      >
                        Remove from account
                      </Button>
                    </>
                  )}
                  {downloadErrors[debate.id] && (
                    <p role="alert" className="w-full text-sm text-red-500">
                      {downloadErrors[debate.id]}
                    </p>
                  )}
                  {docErrors[debate.id] && (
                    <p role="alert" className="w-full text-sm text-red-500">
                      {docErrors[debate.id]}
                    </p>
                  )}
                  {removeErrors[debate.id] && (
                    <p role="alert" className="w-full text-sm text-red-500">
                      {removeErrors[debate.id]}
                    </p>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {!error && debates !== null && nextCursor && (
        <div className="mt-4 flex flex-col items-center gap-2" data-testid="debate-history-load-older">
          <p className="text-xs text-muted-foreground">
            Your account has older rounds. Search, the result filter, the record and Download cover the rounds
            loaded so far.
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={loadingOlder}
            aria-busy={loadingOlder}
            aria-label={`Load up to ${DEBATE_HISTORY_PAGE_SIZE} older rounds`}
            onClick={() => void loadOlder()}
          >
            {loadingOlder ? "Loading older rounds…" : "Load older rounds"}
          </Button>
          {olderError && (
            <p role="alert" className="text-sm text-red-500">
              {olderError}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export default DebateHistory
