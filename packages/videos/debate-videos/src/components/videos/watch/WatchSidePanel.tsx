/**
 * @fileoverview The tabbed column beside the video on the watch page.
 *
 * The column used to hold one thing: YouTube's caption cues, synced to
 * playback. That is the right thing to have open *while* watching and the
 * wrong thing to read afterwards — the cues are three-second fragments with
 * no speakers, no speech boundaries and no punctuation to speak of. So the
 * column is now a tab strip over everything a video can carry beside it:
 *
 *   0. **By speech** — for every round, and for any video whose AI summary
 *      or written analysis goes speech by speech: the round one tab per
 *      speech (see {@link WatchRoundPanel}), with the Alternatives simulator in
 *      each. It opens first when present.
 *      When it is there, its speech tabs are the top bar: the strip above it
 *      shows only when the video also has documents, analysis or host tabs.
 *   1. **Live flow** — for every round: the same red/blue mind map as the
 *      Flow chart modal (last-four-speeches prompt), with bubbles appearing
 *      as the video reaches each speech's time (see {@link WatchLiveFlowPanel}).
 *   2. **LLM summary** — for a video with no speeches (a lecture), an AI
 *      outline of the whole caption track, the default tab. The first viewer
 *      to open it writes it and it is shared for everyone after
 *      (see {@link WatchLectureSummary}).
 *   3. **Captions** — the synced cues, unchanged, right after the LLM
 *      summary. A round shows them as its "Live captions" view instead, so
 *      they get no tab of their own there.
 *   4. **Speeches / Summary** — the long-form documents: the round typed up
 *      speech by speech, and the AI summary of it.
 *   5. **Analysis** — the videos an editor has tied to this one.
 *
 * A host can add its own tabs ahead of these ({@link WatchSideTab}) — the app
 * mounts a featured round's speech docs this way, since this package can't
 * reach the docs or the editor that decodes them.
 *
 * Tabs a video has nothing for are not rendered. A lecture with captions
 * gets the strip for its LLM summary and Captions tabs; a video with even
 * one document gets it too — a lone Summary still reads as a named tab.
 *
 * Every tab scrolls inside the column's fixed height (set by the watch
 * page), and one shared "Auto-scroll" checkbox, remembered per browser,
 * decides whether captions and timed speeches follow playback.
 * @module components/watch/WatchSidePanel
 */

"use client"

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { WatchTranscriptPanel } from "./WatchTranscriptPanel"
import { WatchLectureSummary } from "./WatchLectureSummary"
import { WatchDocumentPanel } from "./WatchDocumentPanel"
import { WatchAnalysisPanel, type LinkedVideo } from "./WatchAnalysisPanel"
import { readSpeechRoute } from "../../../lib/speech-url"
import { WatchRoundPanel, type SpeechDetectionControl, type SpeechFocusRequest } from "./WatchRoundPanel"
import { WatchLiveFlowPanel } from "./WatchLiveFlowPanel"
import { buildRoundSpeeches, type RoundSpeech } from "../../../lib/round-speeches"
import type { RoundContext } from "../../../lib/speech-outcomes"
import {
  orderDocuments,
  VIDEO_DOCUMENT_LABELS,
  type VideoDocument,
} from "../../../lib/video-documents"
import type { TranscriptSnippet } from "../transcript/transcriptUtils"
import { formatCount } from "@debate-ai/rankings/src/format-count"
import { readWatchPreference, writeWatchPreference } from "../../../lib/watch-preferences"

/** A host-supplied tab: its label in the strip and what it shows when open. */
export interface WatchSideTab {
  id: string
  label: string
  /** Shown under the label, e.g. a count. */
  hint?: string
  content: ReactNode
}

interface WatchSidePanelProps {
  /** YouTube's caption cues, already regrouped into sentences. */
  sentences: TranscriptSnippet[]
  captionsLoading: boolean
  /** Long-form documents for this video. See {@link VideoDocument}. */
  documents?: VideoDocument[]
  /** Videos an editor tied to this one. See {@link LinkedVideo}. */
  links?: LinkedVideo[]
  currentTime: number
  onSeek: (seconds: number) => void
  /** A speech the timeline under the player asked to show; opens "By speech". */
  focusSpeech?: SpeechFocusRequest | null
  /** The video, for the per-speech Alternatives view. */
  videoId?: string
  videoTitle?: string
  /**
   * The round's speeches, when the page has already resolved them (with
   * marked starts and caption transcripts applied). Read from the documents
   * otherwise.
   */
  speeches?: RoundSpeech[]
  round?: RoundContext
  roundTranscript?: string
  onMarkStart?: (speechKey: string, seconds: number | null) => void
  markedKeys?: ReadonlySet<string>
  /** The AI "Detect speeches" control for the By speech tab. */
  speechDetection?: SpeechDetectionControl
  /** The round's playback controls, shown beside Auto-scroll on the By speech tab. */
  playbackControls?: ReactNode
  /** Host tabs, shown first. See {@link WatchSideTab}. */
  extraTabs?: WatchSideTab[]
  /** The video's own address, which a linked speech and view follow. See {@link WatchRoundPanel}. */
  routeHref?: string
}


const NO_EXTRA_TABS: WatchSideTab[] = []

/** One tab in the strip. */
interface PanelTab {
  id: string
  label: string
  /** Word count or item count shown under the label. */
  hint?: string
}

export function WatchSidePanel({
  sentences,
  captionsLoading,
  documents = [],
  links = [],
  currentTime,
  onSeek,
  focusSpeech,
  videoId,
  videoTitle,
  speeches: resolvedSpeeches,
  round,
  roundTranscript,
  onMarkStart,
  markedKeys,
  speechDetection,
  playbackControls,
  extraTabs = NO_EXTRA_TABS,
  routeHref,
}: WatchSidePanelProps) {
  const ordered = useMemo(() => orderDocuments(documents), [documents])
  const documentSpeeches = useMemo(() => buildRoundSpeeches(documents), [documents])
  const speeches = resolvedSpeeches ?? documentSpeeches
  const hasCaptions = sentences.length > 0 || captionsLoading
  const lectureVideoId = videoId ?? documents[0]?.videoId

  const tabs = useMemo<PanelTab[]>(() => {
    const list: PanelTab[] = extraTabs.map(({ id, label, hint }) => ({ id: `extra:${id}`, label, hint }))
    if (speeches.length > 0) {
      list.push({ id: "round", label: "By speech", hint: `${speeches.filter((speech) => speech.isSpeech).length} speeches` })
      // Same video id the Flow chart button uses — Live flow reuses that chart path.
      if (videoId ?? documents[0]?.videoId) list.push({ id: "live-flow", label: "Live flow" })
    }
    // A lecture (no speeches) leads with its LLM summary of the captions.
    if (hasCaptions && speeches.length === 0 && lectureVideoId) {
      list.push({ id: "llm", label: "LLM summary" })
    }
    if (hasCaptions && speeches.length === 0) {
      list.push({
        id: "captions",
        label: "Captions",
        hint: sentences.length > 0 ? `${formatCount(sentences.length)} lines` : undefined,
      })
    }
    for (const document of ordered) {
      list.push({
        id: `document:${document.kind}`,
        label: document.title || VIDEO_DOCUMENT_LABELS[document.kind].label,
        hint: document.wordCount ? `${formatCount(document.wordCount)} words` : undefined,
      })
    }
    if (links.length > 0) {
      list.push({ id: "analysis", label: "Analysis", hint: `${links.length} video${links.length === 1 ? "" : "s"}` })
    }
    return list
  }, [extraTabs, speeches, hasCaptions, lectureVideoId, videoId, documents, sentences.length, ordered, links.length])

  const [activeId, setActiveId] = useState<string | null>(null)
  // Starts on, then picks up the stored choice after mount so the server
  // render and the first client render agree.
  const [autoScroll, setAutoScrollState] = useState(true)
  useEffect(() => {
    setAutoScrollState(readWatchPreference("autoScroll"))
  }, [])
  const setAutoScroll = useCallback((value: boolean) => {
    setAutoScrollState(value)
    writeWatchPreference("autoScroll", value)
  }, [])

  // Keep the selection on a tab that still exists: captions arrive after the
  // first paint (and can fail outright), and moving between two watch pages
  // reuses this component with a different set of tabs entirely.
  useEffect(() => {
    setActiveId((current) => {
      if (current && tabs.some((tab) => tab.id === current)) return current
      // A link to a speech (`…/2ar/alternatives`) opens on "By speech".
      const linked = readSpeechRoute(routeHref)
      if ((linked.speech || linked.tab) && tabs.some((tab) => tab.id === "round")) return "round"
      return tabs[0]?.id ?? null
    })
  }, [tabs, routeHref])

  useEffect(() => {
    if (focusSpeech) setActiveId("round")
  }, [focusSpeech])

  if (tabs.length === 0) return null

  const active = activeId ?? tabs[0].id
  const activeExtra = active.startsWith("extra:")
    ? extraTabs.find((tab) => `extra:${tab.id}` === active)
    : undefined
  const activeDocument = active.startsWith("document:")
    ? ordered.find((document) => `document:${document.kind}` === active)
    : undefined

  return (
    <aside className="flex flex-col min-h-0 flex-1 rounded-lg border border-border bg-card/40 overflow-hidden">
      {(tabs.length > 1 || (speeches.length === 0 && (ordered.length > 0 || extraTabs.length > 0))) && (
        <div role="tablist" aria-label="Beside this video" className="flex shrink-0 border-b border-border">
          {tabs.map((tab) => {
            const isActive = tab.id === active
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => setActiveId(tab.id)}
                className={`flex-1 min-w-0 px-2 py-1.5 text-center transition-colors ${
                  isActive
                    ? "bg-background text-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent/40"
                }`}
              >
                <span className="block truncate text-xs font-medium">{tab.label}</span>
                {tab.hint && (
                  <span className="block truncate text-[10px] tabular-nums text-muted-foreground">
                    {tab.hint}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}

      {activeExtra?.content}

      {active === "round" && (
        <WatchRoundPanel
          speeches={speeches}
          documents={ordered}
          currentTime={currentTime}
          onSeek={onSeek}
          autoScroll={autoScroll}
          onAutoScrollChange={setAutoScroll}
          playbackControls={playbackControls}
          focusRequest={focusSpeech}
          videoId={videoId ?? documents[0]?.videoId}
          videoTitle={videoTitle}
          round={round}
          roundTranscript={roundTranscript}
          onMarkStart={onMarkStart}
          markedKeys={markedKeys}
          detection={speechDetection}
          routeHref={routeHref}
          captions={hasCaptions ? { sentences, loading: captionsLoading } : undefined}
        />
      )}

      {active === "live-flow" && (videoId ?? documents[0]?.videoId) && (
        <WatchLiveFlowPanel
          videoId={(videoId ?? documents[0]?.videoId) as string}
          videoTitle={videoTitle}
          speeches={speeches}
          currentTime={currentTime}
          round={round}
        />
      )}

      {active === "llm" && lectureVideoId && (
        <WatchLectureSummary
          videoId={lectureVideoId}
          videoTitle={videoTitle}
          sentences={sentences}
          captionsLoading={captionsLoading}
        />
      )}

      {active === "captions" && (
        <WatchTranscriptPanel
          sentences={sentences}
          loading={captionsLoading}
          currentTime={currentTime}
          onSeek={onSeek}
          embedded
          autoScroll={autoScroll}
          onAutoScrollChange={setAutoScroll}
        />
      )}

      {activeDocument && (
        <WatchDocumentPanel
          document={activeDocument}
          onSeek={onSeek}
          currentTime={currentTime}
          autoScroll={autoScroll}
          onAutoScrollChange={setAutoScroll}
        />
      )}

      {active === "analysis" && <WatchAnalysisPanel links={links} />}
    </aside>
  )
}
