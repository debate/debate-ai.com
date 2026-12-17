/**
 * @fileoverview The watch page's **Live flow** tab: the same red/blue mind
 * map as the Flow chart modal, built with the same last-four-speeches prompt
 * path, with bubbles appearing as the video reaches each speech's time.
 *
 * One of the side-panel modes for rewatching a round fully — beside By speech,
 * Speeches and Summary — so a reader can follow the clash while the round plays.
 * @module components/watch/WatchLiveFlowPanel
 */

"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { AlertTriangle, Loader2, Network, Sparkles } from "lucide-react"
import { Button } from "../../../ui/primitives/button"
import { ScrollArea } from "../../../ui/primitives/scroll-area"
import {
  DEFAULT_FLOW_CHART_INSTRUCTIONS,
  flowChartSpeechColumns,
  sliceFlowChartAtTime,
  type DebateFlowChart,
} from "../../../lib/debate-flow-chart"
import {
  generateRoundFlowChart,
  resolveStoredFlowChart,
  type RoundFlowProgress,
} from "../../../lib/generate-round-flow-chart"
import type { RoundSpeech } from "../../../lib/round-speeches"
import type { RoundContext } from "../../../lib/speech-outcomes"
import { formatTimecode } from "../../../lib/video-documents"
import { readSavedFlowChart, saveFlowChart } from "../../../state/flowChartStore"
import { loadSharedVideoAi, shareVideoAiResult, useSharedVideoAi } from "../../../state/sharedVideoAi"
import { FlowChartView } from "./flow-chart/FlowChartView"

export interface WatchLiveFlowPanelProps {
  videoId: string
  videoTitle?: string
  speeches: RoundSpeech[]
  currentTime: number
  round?: RoundContext
}

export function WatchLiveFlowPanel({
  videoId,
  videoTitle,
  speeches,
  currentTime,
  round,
}: WatchLiveFlowPanelProps) {
  const shared = useSharedVideoAi(videoId)
  const [chart, setChart] = useState<DebateFlowChart | null>(() => readSavedFlowChart(videoId))
  const [progress, setProgress] = useState<RoundFlowProgress>({ step: "idle" })
  const [error, setError] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const autoStarted = useRef<string | null>(null)

  useEffect(() => {
    setChart(readSavedFlowChart(videoId))
    setError(null)
    setWarning(null)
    autoStarted.current = null
  }, [videoId])

  useEffect(() => {
    if (shared.flowChart) setChart((current) => current ?? shared.flowChart)
  }, [shared.flowChart])

  useEffect(() => () => abortRef.current?.abort(), [videoId])

  const generate = async () => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setError(null)
    setWarning(null)
    try {
      const result = await generateRoundFlowChart({
        videoId,
        speeches,
        outlines: shared.summaries,
        videoTitle,
        round,
        instructions: DEFAULT_FLOW_CHART_INSTRUCTIONS,
        signal: controller.signal,
        onProgress: setProgress,
      })
      if (controller.signal.aborted) return
      setChart(result.chart)
      saveFlowChart(videoId, result.chart)
      void shareVideoAiResult(videoId, { kind: "flowchart", key: "", data: result.chart })
      if (result.warning) setWarning(result.warning)
    } catch (runError) {
      if (controller.signal.aborted) return
      setError(runError instanceof Error ? runError.message : "The live flow failed.")
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
        setProgress({ step: "idle" })
      }
    }
  }

  // After local + shared charts are checked, kick off the same last-four path
  // the Flow chart modal uses when nothing is stored yet.
  useEffect(() => {
    if (chart || speeches.length === 0) return
    if (autoStarted.current === videoId) return
    let cancelled = false
    void loadSharedVideoAi(videoId).then((sharedResult) => {
      if (cancelled || autoStarted.current === videoId) return
      const existing = resolveStoredFlowChart(videoId, sharedResult, readSavedFlowChart)
      if (existing) {
        setChart(existing)
        return
      }
      autoStarted.current = videoId
      void generate()
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, videoId, speeches.length])

  const speechKey = speeches.map((speech) => `${speech.label}:${speech.side}:${speech.startSeconds}`).join("|")
  const liveChart = useMemo(() => {
    if (!chart) return null
    return sliceFlowChartAtTime(chart, speeches, currentTime)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, speechKey, currentTime])

  const columns = useMemo(
    () => (liveChart ? flowChartSpeechColumns(liveChart, speeches) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [liveChart, speechKey],
  )

  const busy = progress.step !== "idle"
  const revealed = liveChart?.nodes.length ?? 0
  const total = chart?.nodes.length ?? 0

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="live-flow-panel">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-3 py-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1 font-medium text-foreground">
          <Network className="h-3.5 w-3.5 text-primary" aria-hidden />
          Live flow
        </span>
        <span className="tabular-nums text-muted-foreground" aria-live="polite">
          {chart
            ? `${revealed} of ${total} arguments · ${formatTimecode(currentTime)}`
            : busy
              ? progress.step === "summarizing"
                ? `Summarizing ${progress.label} (${progress.done + 1} of ${progress.total})…`
                : "Building the flow chart…"
              : "No chart yet"}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {busy && (
            <Button type="button" size="sm" variant="outline" onClick={() => abortRef.current?.abort()}>
              Cancel
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" disabled={busy || speeches.length === 0} onClick={() => void generate()}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
            {chart ? "Generate again" : "Generate flow"}
          </Button>
        </div>
      </div>

      {error && (
        <p className="flex items-start gap-1.5 border-b border-border px-3 py-2 text-sm text-destructive" role="alert">
          <AlertTriangle className="size-4 mt-0.5 shrink-0" />
          {error}
        </p>
      )}
      {warning && <p className="border-b border-border px-3 py-1.5 text-xs text-amber-600 dark:text-amber-400">{warning}</p>}

      <ScrollArea className="min-h-0 flex-1">
        <div className="p-3">
          {liveChart && liveChart.nodes.length > 0 ? (
            <FlowChartView
              chart={liveChart}
              columns={columns}
              legend={{ aff: "Aff (blue)", neg: "Neg (red)" }}
              columnsName="Speeches"
              columnName="Speech"
              graphClassName="relative h-[min(52vh,480px)] min-h-[280px] rounded-lg border bg-muted/20 overflow-hidden"
            />
          ) : busy ? (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
              {progress.step === "summarizing"
                ? `Summarizing ${progress.label} (${progress.done + 1} of ${progress.total})…`
                : "Building the flow chart from the last speeches…"}
            </p>
          ) : chart && liveChart && liveChart.nodes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Play into a timed speech — arguments appear on the flow as that speech&apos;s time arrives (aff blue, neg
              red).
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Generate a flow from the last four speeches to follow the clash as the round plays.
            </p>
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
