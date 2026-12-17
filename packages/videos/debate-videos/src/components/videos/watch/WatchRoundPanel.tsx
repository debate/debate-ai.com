/**
 * @fileoverview The round, one tab per speech — the watch page's "By speech"
 * view. Every round gets it: from its AI summary or written analysis when it
 * has one, otherwise from its transcript or its format's standard speech
 * order (see `lib/round-formats.ts`).
 *
 * The document tabs beside it show one document at a time, top to bottom,
 * which is right for reading the whole summary and wrong for following the
 * round: at the 1AR you want the 1AR's summary, its analysis and its words,
 * and nothing else. So this panel turns the round sideways. Each speech (see
 * {@link buildRoundSpeeches}) is a tab, coloured by side, and inside it the
 * summary, analysis and transcript are views of that one speech.
 *
 *   - The speech playing now is highlighted (a red outline and a pulsing dot),
 *     and the panel opens it when it begins, whatever the auto-scroll choice.
 *     Only on a change of speech, so a reader browsing ahead is left alone
 *     until the next one starts.
 *   - Clicking a timed speech's tab also plays the video from it, and starts
 *     that speech's **LLM summary** when it has words and no summary yet.
 *     Arrow keys move between tabs without seeking or summarizing, so
 *     stepping through them does not jump the video around.
 *   - The speech tabs wrap into two rows rather than scrolling sideways, so
 *     every speech, cross-ex included, is in view at once. They are the top
 *     bar of the panel: the round's own speech bar under the player is gone.
 *   - A single **live caption line** sits above the speech tabs — the caption
 *     being spoken now — and collapses to a button, remembered per browser
 *     (see {@link LiveCaptionLine}).
 *   - **Live captions** shows the video's synced YouTube captions (the whole
 *     round, following playback) — the old top-level Captions tab, kept as
 *     a view so the speech tabs can be the only bar above it.
 *   - The chosen view (LLM summary / Summary / Analysis / Transcript /
 *     Alternatives) sticks across speeches, falling back to the first one a
 *     speech actually has. LLM summary is the first view and the default.
 *   - **Alternatives** (see {@link WatchSpeechOutcomes}) is offered on every
 *     speech, written or not: alternative responses the speaker could have
 *     given, with a judge panel's predicted ballots after each. A speech
 *     with a run saved in this browser gets a sparkle on its tab.
 *   - **Mark start** sets the speech's start to the current video time, for
 *     rounds whose documents don't time their speeches (see
 *     `state/speechStartMarks.ts`). A marked start can be cleared again.
 *   - **Detect speeches** does every Mark start at once: the model reads the
 *     whole caption track, names the format and times each speech (see
 *     `lib/speech-segmentation.ts`). The page owns that request; this panel
 *     only shows its button and status ({@link SpeechDetectionControl}).
 *   - **LLM summary** outlines the speech's key points and warrants in
 *     bullet phrases from its transcript (see `lib/speech-summary.ts`),
 *     shown in its own view — the first one — and kept in this browser.
 * @module components/watch/WatchRoundPanel
 */

"use client"

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import {
  Bot,
  Captions,
  FileText,
  Flag,
  GitBranch,
  ListTree,
  Loader2,
  NotebookPen,
  Play,
  RotateCcw,
  ScrollText,
  Sparkles,
  Wand2,
  X,
  type LucideIcon,
} from "lucide-react"
import { ScrollArea } from "../../../ui/primitives/scroll-area"
import { playingSpeechIndex, type RoundSpeech } from "../../../lib/round-speeches"
import { formatTimecode, type VideoDocument, type VideoDocumentKind } from "../../../lib/video-documents"
import { renderDocumentMarkdown } from "../../../lib/document-markdown"
import { AutoScrollToggle } from "./AutoScrollToggle"
import { WatchTranscriptPanel } from "./WatchTranscriptPanel"
import { LiveCaptionLine } from "./LiveCaptionLine"
import type { TranscriptSnippet } from "../transcript/transcriptUtils"
import { LARGE_MARKDOWN_CLASSES, MARKDOWN_CLASSES } from "./WatchDocumentPanel"
import { SPEECH_SIDE_STYLES } from "./speech-side-styles"
import { WatchSpeechOutcomes } from "./WatchSpeechOutcomes"
import type { RoundContext } from "../../../lib/speech-outcomes"
import { cachedSpeechKeys } from "../../../state/speechOutcomeCache"
import { readSpeechSummaries, writeSpeechSummary } from "../../../state/speechAiCache"
import { requestSpeechSummary } from "../../../lib/speech-ai-client"
import { shareVideoAiResult, sharedOutcomeSpeechKeys, useSharedVideoAi } from "../../../state/sharedVideoAi"
import { findSpeechBySlug, readSpeechRoute, speechSlug, writeSpeechRoute } from "../../../lib/speech-url"

/** A document view, the live captions, the AI alternative-responses view, or the AI outline. */
type SpeechView = VideoDocumentKind | "captions" | "alternatives" | "llm"

/** The views inside a speech, in the order they are offered. */
const VIEWS: Array<{ kind: SpeechView; label: string; icon: LucideIcon }> = [
  { kind: "llm", label: "LLM summary", icon: Sparkles },
  { kind: "summary", label: "Summary", icon: FileText },
  { kind: "analysis", label: "Analysis", icon: NotebookPen },
  { kind: "captions", label: "Live captions", icon: Captions },
  { kind: "transcript", label: "Transcript", icon: ScrollText },
  { kind: "alternatives", label: "Alternatives", icon: GitBranch },
]

function isSpeechView(value: string | null | undefined): value is SpeechView {
  return VIEWS.some(({ kind }) => kind === value)
}

/** A request from outside the panel — the timeline — to show a speech. */
export interface SpeechFocusRequest {
  key: string
  /** Bumped on every request, so asking for the same speech twice still lands. */
  seq: number
}

/**
 * The page's "Detect speeches" request, as the panel shows it. The page owns
 * it because the result re-times the whole round, timeline included.
 *
 * @see {@link SpeechDetectionControl} in `@debate-ai/timer` — the shared shape
 * this re-exports so the dialog and the panel agree.
 */
export type SpeechDetectionControl = import("@debate-ai/timer").SpeechDetectionControl

interface WatchRoundPanelProps {
  speeches: RoundSpeech[]
  /** The video's documents, for the AI attribution line. */
  documents?: VideoDocument[]
  currentTime?: number
  onSeek?: (seconds: number) => void
  autoScroll?: boolean
  onAutoScrollChange?: (value: boolean) => void
  /** The round's playback controls (Skip breaks, Start at, Speech starts), shown beside Auto-scroll. */
  playbackControls?: ReactNode
  focusRequest?: SpeechFocusRequest | null
  /** The video, for the Alternatives view; without it the view is not offered. */
  videoId?: string
  videoTitle?: string
  /** What the video's metadata says about the round, for the Alternatives prompt. */
  round?: RoundContext
  /** The whole round's captions, for Alternatives on a speech with nothing of its own. */
  roundTranscript?: string
  /**
   * Sets (or, with `null`, clears) a speech's start. Without it the panel
   * offers no Mark start control.
   */
  onMarkStart?: (speechKey: string, seconds: number | null) => void
  /** Speeches whose start the reader marked, and so can clear. */
  markedKeys?: ReadonlySet<string>
  /** The AI speech detection; without it the panel offers no Detect control. */
  detection?: SpeechDetectionControl
  /**
   * The video's own address, which the open speech and view are written
   * after (`<routeHref>/2ar/alternatives`). Without it, or on a page at another
   * address, they go in the query string.
   */
  routeHref?: string
  /**
   * The video's synced YouTube captions, for the Live captions view. Without
   * it (or with no lines and nothing loading) the view is not offered.
   */
  captions?: { sentences: TranscriptSnippet[]; loading: boolean }
}

const NO_KEYS: ReadonlySet<string> = new Set()

export function WatchRoundPanel({
  speeches,
  documents = [],
  currentTime = 0,
  onSeek,
  autoScroll = true,
  onAutoScrollChange,
  playbackControls,
  focusRequest,
  videoId,
  videoTitle,
  round,
  roundTranscript,
  onMarkStart,
  markedKeys = NO_KEYS,
  detection,
  routeHref,
  captions,
}: WatchRoundPanelProps) {
  const [activeKey, setActiveKey] = useState(speeches[0]?.key ?? "")
  const [view, setView] = useState<SpeechView>("llm")
  /** Runs and outlines any viewer already saved for this video (`state/sharedVideoAi.ts`). */
  const shared = useSharedVideoAi(videoId)
  const [ownSimulated, setSimulated] = useState<Set<string>>(() => new Set())
  useEffect(() => {
    setSimulated(videoId ? cachedSpeechKeys(videoId) : new Set())
  }, [videoId])
  const simulated = useMemo(
    () => new Set([...ownSimulated, ...sharedOutcomeSpeechKeys(shared)]),
    [ownSimulated, shared],
  )
  /** LLM outlines by speech key, for this video — this browser's own over the shared ones. */
  const [ownOutlines, setOutlines] = useState<Record<string, string>>({})
  const outlines = useMemo(() => ({ ...shared.summaries, ...ownOutlines }), [shared.summaries, ownOutlines])
  /** The speech whose outline is being written, and the last failure. */
  const [summarizing, setSummarizing] = useState<string | null>(null)
  const [summaryError, setSummaryError] = useState<{ key: string; message: string } | null>(null)
  const summaryVideo = useRef(videoId)
  useEffect(() => {
    summaryVideo.current = videoId
    setOutlines(videoId ? readSpeechSummaries(videoId) : {})
    setSummarizing(null)
    setSummaryError(null)
  }, [videoId])
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  /** The view tabs, for the sliding highlight behind the chosen one. */
  const viewTabRefs = useRef<Partial<Record<SpeechView, HTMLButtonElement | null>>>({})
  const [viewHighlight, setViewHighlight] = useState<{ left: number; top: number; width: number; height: number } | null>(
    null,
  )

  const playingIndex = useMemo(() => playingSpeechIndex(speeches, currentTime), [speeches, currentTime])
  const isTimed = useMemo(() => speeches.some((speech) => speech.startSeconds !== null), [speeches])

  // The URL's speech and view (`…/2ar/alternatives`), read once per video. The speech waits here
  // until a round that has it arrives (detection can re-time it later), and
  // `pinnedAt` holds the playing speech at that moment so following playback
  // doesn't snap straight back off the linked speech.
  const urlSpeech = useRef<string | null>(null)
  const pinnedAt = useRef<number | null>(null)
  const synced = useRef<{ speech: string; tab: SpeechView } | null>(null)
  useEffect(() => {
    const { speech, tab } = readSpeechRoute(routeHref)
    urlSpeech.current = speech
    synced.current = null
    if (isSpeechView(tab)) setView(tab)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId])

  // A different video brings a different round.
  useEffect(() => {
    const linked = findSpeechBySlug(speeches, urlSpeech.current)
    if (linked) {
      urlSpeech.current = null
      pinnedAt.current = playingIndex
      setActiveKey(linked.key)
      return
    }
    setActiveKey((current) =>
      speeches.some((speech) => speech.key === current) ? current : (speeches[0]?.key ?? ""),
    )
  }, [speeches])

  // The speech playing opens on its own, whatever the auto-scroll choice
  // (which only decides whether the text inside a view follows playback).
  useEffect(() => {
    if (playingIndex < 0) return
    if (pinnedAt.current !== null) {
      if (pinnedAt.current === playingIndex) return
      pinnedAt.current = null
    }
    setActiveKey(speeches[playingIndex].key)
  }, [playingIndex, speeches])

  useEffect(() => {
    if (focusRequest && speeches.some((speech) => speech.key === focusRequest.key)) {
      urlSpeech.current = null
      pinnedAt.current = null
      setActiveKey(focusRequest.key)
    }
  }, [focusRequest, speeches])

  // Mirror the open speech and view into the URL, so a reload or a shared
  // link lands on them. Replaces rather than pushes: stepping through
  // speeches shouldn't fill the back button. The first state is left out of
  // the URL unless the URL asked for it.
  useEffect(() => {
    if (!activeKey) return
    // A linked speech this round doesn't have (yet): keep the link as it is,
    // but write whatever the reader picks next.
    if (urlSpeech.current) {
      synced.current = { speech: "", tab: view }
      return
    }
    const next = { speech: speechSlug(speeches, activeKey), tab: view }
    if (!next.speech) return
    const last = synced.current
    synced.current = next
    if (!last || (last.speech === next.speech && last.tab === next.tab)) return
    writeSpeechRoute(routeHref, next.speech, next.tab)
  }, [activeKey, view, speeches, routeHref])

  const activeIndex = Math.max(
    0,
    speeches.findIndex((speech) => speech.key === activeKey),
  )
  const active = speeches[activeIndex]
  // The LLM summary is the first view of any speech it can be written for:
  // one with an outline already, one being written, or one with words to outline.
  const hasOutline = Boolean(
    active &&
      (outlines[active.key] ||
        summarizing === active.key ||
        summaryError?.key === active.key ||
        (videoId && active.isSpeech && active.parts.transcript?.trim())),
  )
  const hasCaptions = Boolean(captions && (captions.sentences.length > 0 || captions.loading))
  const views = VIEWS.filter(({ kind }) =>
    kind === "alternatives"
      ? Boolean(videoId && active?.isSpeech)
      : kind === "llm"
        ? hasOutline
        : kind === "captions"
          ? hasCaptions
          : active?.parts[kind],
  )
  // A speech with nothing written still has Alternatives, but a reader who asked
  // for the summary should land on words where there are any.
  // Live captions is only opened on purpose, never as the fallback.
  const shownView = views.some(({ kind }) => kind === view)
    ? view
    : (views.find(({ kind }) => kind !== "captions") ?? views[0])?.kind
  const body =
    shownView === "llm"
      ? active && outlines[active.key]
      : shownView && shownView !== "alternatives" && shownView !== "captions"
        ? active?.parts[shownView]
        : undefined
  const html = useMemo(() => (body ? renderDocumentMarkdown(body) : ""), [body])
  // Two rows of speech tabs: half the speeches (rounded up) per row. A short
  // round fits on one.
  const stripColumns = speeches.length > 5 ? Math.ceil(speeches.length / 2) : speeches.length
  const source = documents.find((document) => document.kind === shownView)

  const viewKinds = views.map(({ kind }) => kind).join(",")
  useLayoutEffect(() => {
    const tab = shownView ? viewTabRefs.current[shownView] : null
    if (!tab) {
      setViewHighlight(null)
      return
    }
    const place = () =>
      setViewHighlight({ left: tab.offsetLeft, top: tab.offsetTop, width: tab.offsetWidth, height: tab.offsetHeight })
    place()
    // The tabs reflow (and can wrap) as the panel resizes.
    if (typeof ResizeObserver === "undefined" || !tab.parentElement) return
    const observer = new ResizeObserver(place)
    observer.observe(tab.parentElement)
    return () => observer.disconnect()
  }, [shownView, viewKinds])

  if (!active) return null

  const selectSpeech = (index: number, seek: boolean) => {
    const speech = speeches[index]
    urlSpeech.current = null
    pinnedAt.current = null
    setActiveKey(speech.key)
    if (!seek) return
    // A click plays the speech from its start (the page's seek also plays)…
    if (onSeek && speech.startSeconds !== null) onSeek(speech.startSeconds)
    // …and starts its LLM summary, unless it has one or one is on its way.
    const text = speech.parts.transcript?.trim() ?? ""
    if (videoId && speech.isSpeech && text && !outlines[speech.key] && summarizing !== speech.key) {
      void summarize(speech, text, false)
    }
  }

  const handleStripKeyDown = (event: KeyboardEvent) => {
    let next: number | null = null
    if (event.key === "ArrowRight") next = (activeIndex + 1) % speeches.length
    if (event.key === "ArrowLeft") next = (activeIndex - 1 + speeches.length) % speeches.length
    if (event.key === "Home") next = 0
    if (event.key === "End") next = speeches.length - 1
    if (next === null) return
    event.preventDefault()
    selectSpeech(next, false)
    tabRefs.current[speeches[next].key]?.focus()
  }

  const speechText = active.parts.transcript?.trim() ?? ""

  /** Writes a speech's outline; `open` also switches to the LLM summary view. */
  const summarize = async (speech: RoundSpeech, text: string, open = true) => {
    if (!videoId) return
    const forVideo = videoId
    if (open) setView("llm")
    setSummarizing(speech.key)
    setSummaryError(null)
    try {
      const outline = await requestSpeechSummary({
        heading: speech.heading,
        side: speech.side,
        transcript: text,
        videoTitle,
        format: round?.format,
      })
      if (summaryVideo.current !== forVideo) return
      writeSpeechSummary(forVideo, speech.key, outline)
      void shareVideoAiResult(forVideo, { kind: "summary", key: speech.key, data: outline }, { replace: true })
      setOutlines((current) => ({ ...current, [speech.key]: outline }))
    } catch (error) {
      if (summaryVideo.current !== forVideo) return
      setSummaryError({ key: speech.key, message: error instanceof Error ? error.message : "The summary failed." })
    } finally {
      if (summaryVideo.current === forVideo) setSummarizing((current) => (current === speech.key ? null : current))
    }
  }

  const handleSummaryClick = () => {
    if (outlines[active.key] || summarizing === active.key || !speechText) setView("llm")
    else void summarize(active, speechText)
  }

  return (
    <div className="flex flex-col min-h-0 flex-1">
      {hasCaptions && captions && (
        <LiveCaptionLine sentences={captions.sentences} loading={captions.loading} currentTime={currentTime} />
      )}
      <div
        role="tablist"
        aria-label="Speeches"
        onKeyDown={handleStripKeyDown}
        className="grid shrink-0 gap-1 border-b border-border bg-muted/30 p-1.5"
        style={{ gridTemplateColumns: `repeat(${Math.max(stripColumns, 1)}, minmax(0, 1fr))` }}
      >
        {speeches.map((speech, index) => {
          const isActive = index === activeIndex
          const isPlaying = index === playingIndex
          return (
            <button
              key={speech.key}
              ref={(el) => {
                tabRefs.current[speech.key] = el
              }}
              id={`speech-tab-${index}`}
              role="tab"
              type="button"
              aria-selected={isActive}
              aria-controls="speech-panel"
              tabIndex={isActive ? 0 : -1}
              title={speech.startSeconds !== null ? `${speech.heading} · ${formatTimecode(speech.startSeconds)}` : speech.heading}
              onClick={() => selectSpeech(index, true)}
              aria-current={isPlaying ? "time" : undefined}
              className={`inline-flex min-w-0 items-center justify-center gap-1 rounded-md border px-1 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                isPlaying
                  ? "border-red-500/70 bg-red-500/10 text-foreground shadow-sm ring-1 ring-red-500/40"
                  : isActive
                    ? "border-border bg-background text-foreground shadow-sm"
                    : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${SPEECH_SIDE_STYLES[speech.side].dot}`} aria-hidden />
              <span className="truncate">{speech.label}</span>
              {simulated.has(speech.key) && (
                <Sparkles className="h-2.5 w-2.5 shrink-0 text-primary" aria-label="has simulated alternatives" />
              )}
              {isPlaying && (
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-500 animate-pulse motion-reduce:animate-none">
                  <span className="sr-only">(playing)</span>
                </span>
              )}
            </button>
          )
        })}
      </div>

      {detection && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border px-3 py-1.5 text-[11px]">
          <button
            type="button"
            onClick={detection.onDetect}
            disabled={detection.running || !detection.available}
            className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 font-medium hover:bg-accent transition-colors disabled:opacity-50 disabled:hover:bg-transparent"
            title={
              detection.available
                ? "Read the whole transcript with AI to find the format and where every speech begins and ends"
                : "Waiting for the captions"
            }
          >
            {detection.running ? (
              <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" />
            ) : (
              <Wand2 className="h-3 w-3" />
            )}
            {detection.running ? "Detecting speeches…" : detection.result ? "Detect again" : "Detect speeches"}
          </button>
          {detection.result && !detection.running && (
            <span className="text-muted-foreground">{detection.result}</span>
          )}
          {detection.onClear && !detection.running && (
            <button
              type="button"
              onClick={detection.onClear}
              className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              Clear
            </button>
          )}
          {detection.error && !detection.running && (
            <span role="alert" className="text-destructive">
              {detection.error}
            </span>
          )}
        </div>
      )}

      <div
        id="speech-panel"
        role="tabpanel"
        aria-labelledby={`speech-tab-${activeIndex}`}
        className="flex flex-col min-h-0 flex-1"
      >
        <div className="shrink-0 border-b border-border px-3 py-1">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            {views.length > 1 && (
              <div
                role="tablist"
                aria-label={`${active.label} views`}
                className="relative inline-flex flex-wrap gap-0.5 rounded-lg bg-muted p-1"
              >
                {viewHighlight && (
                  // The chosen view's highlight slides from tab to tab.
                  <span
                    aria-hidden
                    className="pointer-events-none absolute rounded-md bg-background shadow-sm transition-all duration-300 ease-out motion-reduce:transition-none"
                    style={viewHighlight}
                  />
                )}
                {views.map(({ kind, label, icon: Icon }) => (
                  <button
                    key={kind}
                    ref={(el) => {
                      viewTabRefs.current[kind] = el
                    }}
                    role="tab"
                    type="button"
                    aria-selected={kind === shownView}
                    onClick={() => (kind === "llm" ? handleSummaryClick() : setView(kind))}
                    className={`group relative z-10 inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-200 ${
                      kind === shownView ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                    } ${kind === shownView && !viewHighlight ? "bg-background shadow-sm" : ""}`}
                  >
                    <Icon
                      aria-hidden
                      className={`h-4 w-4 shrink-0 transition-transform duration-300 motion-reduce:transition-none ${
                        kind === shownView ? "scale-110 text-primary" : "group-hover:scale-110"
                      }`}
                    />
                    {label}
                  </button>
                ))}
              </div>
            )}
            <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">
              {isTimed && onAutoScrollChange && shownView !== "captions" && (
                <AutoScrollToggle checked={autoScroll} onChange={onAutoScrollChange} />
              )}
              {playbackControls}
              {active.startSeconds !== null && onSeek && (
                <button
                  type="button"
                  onClick={() => onSeek(active.startSeconds as number)}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-[11px] tabular-nums hover:bg-accent transition-colors"
                  aria-label={`Play ${active.label} from ${formatTimecode(active.startSeconds)}`}
                >
                  <Play className="h-3 w-3" />
                  {formatTimecode(active.startSeconds)}
                </button>
              )}
              {onMarkStart && markedKeys.has(active.key) && (
                <button
                  type="button"
                  onClick={() => onMarkStart(active.key, null)}
                  className="inline-flex items-center rounded-md border border-border p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                  aria-label={`Clear ${active.label}'s start`}
                  title="Clear this start"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
              {videoId && active.isSpeech && (
                <button
                  type="button"
                  onClick={handleSummaryClick}
                  disabled={!speechText || summarizing === active.key}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-[11px] hover:bg-accent transition-colors disabled:opacity-50 disabled:hover:bg-transparent"
                  title={
                    speechText
                      ? `Outline ${active.label}'s key points and warrants with AI`
                      : "No transcript for this speech yet — mark or detect where it starts first"
                  }
                >
                  {summarizing === active.key ? (
                    <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <ListTree className="h-3 w-3" />
                  )}
                  LLM summary
                </button>
              )}
              {onMarkStart && (
                <button
                  type="button"
                  onClick={() => onMarkStart(active.key, currentTime)}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-[11px] hover:bg-accent transition-colors"
                  title={`Set ${active.label}'s start to the video's current time (${formatTimecode(currentTime)})`}
                >
                  <Flag className="h-3 w-3" />
                  Mark start
                </button>
              )}
            </div>
          </div>
          {onMarkStart && !isTimed && (
            <p className="mt-1 text-[10px] text-muted-foreground">
              Play to where each speech begins and press Mark start
              {detection ? ", or let Detect speeches find them all" : ""} — the timeline, the playing marker and
              each speech&apos;s captions follow.
            </p>
          )}
        </div>

        {/* Keyed by speech and view, so each switch fades the new view in. */}
        <div
          key={`${active.key}:${shownView}`}
          className="flex min-h-0 flex-1 flex-col animate-in fade-in-0 slide-in-from-bottom-1 duration-300 motion-reduce:animate-none"
        >
        {shownView === "captions" && captions ? (
          <WatchTranscriptPanel
            sentences={captions.sentences}
            loading={captions.loading}
            currentTime={currentTime}
            onSeek={onSeek ?? (() => {})}
            embedded
            autoScroll={autoScroll}
            onAutoScrollChange={onAutoScrollChange}
          />
        ) : shownView === "alternatives" && videoId ? (
          <WatchSpeechOutcomes
            videoId={videoId}
            videoTitle={videoTitle}
            speeches={speeches}
            index={activeIndex}
            round={round}
            roundTranscript={roundTranscript}
            onSimulated={(key) => setSimulated((current) => new Set(current).add(key))}
          />
        ) : (
        <ScrollArea className="flex-1 min-h-0">
          <div className="p-3">
            {shownView === "llm" && summarizing === active.key ? (
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" />
                Outlining {active.label}&apos;s key points and warrants…
              </p>
            ) : shownView === "llm" && summaryError?.key === active.key && !html ? (
              <p role="alert" className="text-sm text-destructive">
                {summaryError.message}
              </p>
            ) : shownView === "llm" && !html && speechText ? (
              <button
                type="button"
                onClick={() => void summarize(active, speechText)}
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs hover:bg-accent transition-colors"
              >
                <ListTree className="h-3 w-3" />
                Write {active.label}&apos;s LLM summary
              </button>
            ) : html ? (
              <div
                className={shownView === "llm" ? LARGE_MARKDOWN_CLASSES : MARKDOWN_CLASSES}
                // Sanitized by renderDocumentMarkdown: raw HTML is escaped
                // and only http(s)/mailto URLs survive.
                dangerouslySetInnerHTML={{ __html: html }}
              />
            ) : (
              <p className="text-xs italic text-muted-foreground">
                Nothing written for this speech yet
                {onMarkStart && active.startSeconds === null ? " — mark where it starts and its captions show here" : ""}.
              </p>
            )}
          </div>
        </ScrollArea>
        )}
        </div>

        {shownView === "llm" && outlines[active.key] && summarizing !== active.key && (
          <p className="flex items-center justify-between gap-2 border-t border-border px-3 py-1.5 text-[10px] text-muted-foreground shrink-0">
            <span className="flex items-center gap-1">
              <Bot className="h-3 w-3 shrink-0" />
              AI outline from the captions — check it against the video.
            </span>
            {speechText && (
              <button
                type="button"
                onClick={() => void summarize(active, speechText)}
                className="inline-flex items-center gap-1 hover:text-foreground"
              >
                <RotateCcw className="h-3 w-3" />
                Run again
              </button>
            )}
          </p>
        )}

        {shownView !== "alternatives" && shownView !== "llm" && shownView !== "captions" && source?.author === "ai" && (
          <p className="flex items-center gap-1 border-t border-border px-3 py-1.5 text-[10px] text-muted-foreground shrink-0">
            <Bot className="h-3 w-3 shrink-0" />
            Generated{source.model ? ` by ${source.model}` : ""} — check it against the video before relying on it.
          </p>
        )}
      </div>
    </div>
  )
}