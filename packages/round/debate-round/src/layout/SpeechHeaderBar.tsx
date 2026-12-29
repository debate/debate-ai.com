/**
 * @fileoverview Header bar for debate speeches, providing timer controls and recording management.
 */

"use client"


import React, { useState, useEffect, useRef, useCallback } from "react"
import type { Round } from "../types/flow"
import { Quote, ChevronLeft, ChevronRight, Menu } from "lucide-react"
import type { ViewMode } from "../types/debate-flow"
import { ViewModeSelector } from "../controls/ViewModeSelector"
import { Button } from "../ui/primitives/button"
import { SpeechRecordingPlayer, SpeechRecordingMenu } from "@debate-ai/timer/src/recorder/SpeechRecordingPlayer"
import { SpeechWordStats } from "@debate-ai/timer/src/timers/SpeechWordStats"
import { useFlowStore } from "../state/store"
import { speechRecordingKey } from "@debate-ai/timer/src/recorder/spoken-words-store"
import { SpeechTimer } from "@debate-ai/timer/src/timers/SpeechTimer"
import { debateStyles, debateStyleMap } from "@debate-ai/timer/src/formats/debate-format-times"
import { useSpeechRecordingStatus } from "../hooks/useSpeechRecordingStatus"
import { useSpeechWordStats } from "../hooks/useSpeechWordStats"
import { SpeechDocLinkPicker } from "../controls/SpeechDocLinkPicker"
import { getRoundRecordingShareEmails } from "../round/round-recording-share"
import { roundRecordingFor } from "../round/round-recording-items"
import { loadRoundSpeechDoc } from "../round/round-speech-docs"
import { settings } from "../state/settings"
import { cn } from "../ui/lib/utils"
import { useAiOutcomeResponsesAction } from "../dialogs/AiOutcomeResponsesDialog"
import { useYouTubeSpeechAction } from "../dialogs/YouTubeSpeechDialog"
import { useClarityRequestAction } from "../hooks/useClarityRequests"

/** Resolve which debater email corresponds to a given speech column name. */
function getSpeakerEmail(speechName: string, round: Round): string {
  const lower = speechName.toLowerCase()
  if (lower.includes("1a") || lower === "ac") return round.debaters.aff[0] ?? ""
  if (lower.includes("2a")) return round.debaters.aff[1] ?? ""
  if (lower.includes("1n") || lower === "nc") return round.debaters.neg[0] ?? ""
  if (lower.includes("2n")) return round.debaters.neg[1] ?? ""
  return ""
}

/** A recording is "near" the speech length if it's at least 60% of the allocated time. */
const NEAR_SPEECH_RATIO = 0.6

export interface SpeechHeaderBarProps {
  /** The speech/column name, e.g. "1AR", "2NC". */
  speechName: string
  /** Active view mode applied to the markdown editor. */
  viewMode?: ViewMode
  /** Whether the quote view overlay is currently active. */
  quoteView?: boolean
  /** Handler called when the user selects a different view mode. */
  onViewModeChange?: (mode: ViewMode) => void
  /** Handler called when the quote view toggle button is clicked. */
  onQuoteViewToggle?: () => void
  /** Controlled timer time in ms. When provided, persists state across navigation. */
  controlledTime?: number
  /** Controlled timer reset time in ms. When provided, persists state across navigation. */
  controlledResetTime?: number
  /** Controlled timer run state. When provided, persists state across navigation. */
  controlledTimerRunState?: { name: "paused" } | { name: "running"; startTime: number } | { name: "done" }
  /** Callback when controlled time changes. */
  onControlledTimeChange?: (time: number) => void
  /** Callback when controlled reset time changes. */
  onControlledResetTimeChange?: (resetTime: number) => void
  /** Callback when controlled timer run state changes. */
  onControlledTimerRunStateChange?: (state: { name: "paused" } | { name: "running"; startTime: number } | { name: "done" }) => void
  /** Callback to reset prep timers to their defaults. */
  onResetPrepTimers?: () => void
  /** Whether backward speech navigation is available. */
  canNavigatePrev?: boolean
  /** Whether forward speech navigation is available. */
  canNavigateNext?: boolean
  /** Handler called when the user navigates to the previous speech. */
  onNavigatePrev?: () => void
  /** Handler called when the user navigates to the next speech. */
  onNavigateNext?: () => void
  /** When provided, renders a hamburger menu button for mobile sidebar access. */
  onMobileMenuClick?: () => void
  /** Whether to render the recording ellipsis menu (mic selector, reset, upload, delete).
   *  Defaults to true; the round sidebar shows it under the speech (see
   *  `recordingMenuPlacement`) and the global {@link SpeechControlsTopBar} then hides its copy. */
  showRecordingMenu?: boolean
  /**
   * Where the recording menu (mic selector with live waveform, timer resets,
   * upload/share/delete) renders: `"inline"` at the end of the timer row, or
   * `"below"` on its own labeled row under the speech — how the round sidebar
   * shows it. Only applies when `showRecordingMenu` is true.
   */
  recordingMenuPlacement?: "inline" | "below"
  /** Controlled selected microphone device ID, shared with an external recording menu. */
  micDeviceId?: string
  /** Callback when the microphone device changes. */
  onMicDeviceChange?: (deviceId: string | undefined) => void
  /** Controlled recording-enabled flag, shared with an external recording menu. */
  recordingEnabled?: boolean
  /** Callback when the recording-enabled flag changes. */
  onRecordingEnabledChange?: (enabled: boolean) => void
}

export function SpeechHeaderBar({
  speechName,
  viewMode = "read",
  quoteView = false,
  onViewModeChange,
  onQuoteViewToggle,
  controlledTime,
  controlledResetTime,
  controlledTimerRunState,
  onControlledTimeChange,
  onControlledResetTimeChange,
  onControlledTimerRunStateChange,
  onResetPrepTimers,
  canNavigatePrev,
  canNavigateNext,
  onNavigatePrev,
  onNavigateNext,
  onMobileMenuClick,
  showRecordingMenu = true,
  recordingMenuPlacement = "inline",
  micDeviceId: controlledMicDeviceId,
  onMicDeviceChange,
  recordingEnabled: controlledRecordingEnabled,
  onRecordingEnabledChange,
}: SpeechHeaderBarProps) {
  const { rounds, flows, selected } = useFlowStore()
  const currentFlow = flows[selected]
  const currentRound = currentFlow?.roundId
    ? rounds.find((r: any) => r.id === currentFlow.roundId)
    : undefined

  // Local fallback mic/recording state (used when not controlled by a parent
  // that shares it with an external recording menu, e.g. SpeechControlsTopBar)
  const [localMicDeviceId, setLocalMicDeviceId] = useState<string | undefined>()
  const [localRecordingEnabled, setLocalRecordingEnabled] = useState(true)
  const micDeviceId = onMicDeviceChange ? controlledMicDeviceId : localMicDeviceId
  const setMicDeviceId = onMicDeviceChange ?? setLocalMicDeviceId
  const recordingEnabled = onRecordingEnabledChange ? (controlledRecordingEnabled ?? true) : localRecordingEnabled
  const setRecordingEnabled = onRecordingEnabledChange ?? setLocalRecordingEnabled

  // Portal ref for recording seekable progress bar in top edge
  const progressBarPortalRef = useRef<HTMLDivElement>(null)
  const [isRecordingPlaying, setIsRecordingPlaying] = useState(false)
  const handleRecordingPlayingChange = useCallback((playing: boolean) => {
    setIsRecordingPlaying(playing)
  }, [])

  // -- Timer State --
  const currentDebateStyleIndex = (settings.data.debateStyle?.value as number) ?? 0
  const currentStyleKey = debateStyleMap[currentDebateStyleIndex]
  const debateStyle = debateStyles[currentStyleKey]

  const speechIndex = debateStyle?.timerSpeeches.findIndex((s: any) => s.name.toUpperCase() === speechName.toUpperCase()) ?? -1
  const safeSpeechIndex = speechIndex !== -1 ? speechIndex : 0
  const defaultTimeMs = debateStyle?.timerSpeeches[safeSpeechIndex]?.time * 60 * 1000 || 0

  type RunState = { name: "paused" } | { name: "running"; startTime: number } | { name: "done" }

  // Local fallback state (used when no controlled callbacks are provided)
  const [localTime, setLocalTime] = useState(defaultTimeMs)
  const [localResetTime, setLocalResetTime] = useState(defaultTimeMs)
  const [localTimerState, setLocalTimerState] = useState<RunState>({ name: "paused" })

  // Controlled mode: use callbacks when provided so state persists outside this component
  const isControlled = onControlledTimeChange !== undefined && onControlledTimerRunStateChange !== undefined

  // Effective time, resetTime, and run-state: prefer controlled values (falling back to defaults) when controlled
  const time = isControlled ? (controlledTime ?? defaultTimeMs) : localTime
  const resetTime = isControlled ? (controlledResetTime ?? defaultTimeMs) : localResetTime
  const timerState: RunState = isControlled ? (controlledTimerRunState ?? { name: "paused" }) : localTimerState

  const setTime = (t: number) => {
    if (isControlled) {
      onControlledTimeChange!(t)
    } else {
      setLocalTime(t)
    }
  }
  const setResetTime = (t: number) => {
    if (isControlled) {
      onControlledResetTimeChange?.(t)
    } else {
      setLocalResetTime(t)
    }
  }
  const setTimerState = (s: RunState) => {
    if (isControlled) {
      onControlledTimerRunStateChange!(s)
    } else {
      setLocalTimerState(s)
    }
  }

  // Track recording status/duration for this speech — re-read when a recording is saved
  const recordingRoundId = currentRound ? String(currentRound.id) : undefined
  const { hasRecording, recordingDurationSec, deleteRecording } = useSpeechRecordingStatus(speechName, recordingRoundId)

  // Update local reset time when speech or debate style changes (for non-controlled mode)
  useEffect(() => {
    if (!isControlled) {
      setLocalResetTime(defaultTimeMs)
    }
  }, [speechName, defaultTimeMs, isControlled])

  // Speech-sync reading mode — broadcasts elapsed time to QuoteView cards
  const [speechSyncEnabled, setSpeechSyncEnabled] = useState(false)

  // Words read / underlined / highlighted from the speech doc (linked editor
  // document or the flow's own), and words spoken from the recording.
  const wordStats = useSpeechWordStats(currentFlow, speechName, { live: true })
  const participantEmails = getRoundRecordingShareEmails(currentRound)
  const roundRecording = {
    ...roundRecordingFor(currentRound, debateStyle?.timerSpeeches),
    loadSpeechDoc: loadRoundSpeechDoc,
  }

  const speakerEmail = currentRound ? getSpeakerEmail(speechName, currentRound) : ""
  const hasN = speechName.includes("N")
  const hasA = speechName.includes("A")

  // Hide the timer when: timer is done AND recording duration is near the speech's allocated time
  const speechTimeSec = (debateStyle?.timerSpeeches[safeSpeechIndex]?.time ?? 0) * 60
  const hasNearFullRecording = recordingDurationSec !== null && speechTimeSec > 0 && recordingDurationSec >= speechTimeSec * NEAR_SPEECH_RATIO
  const timerDone = timerState.name === "done" || time <= 0
  const hideTimer = hasNearFullRecording && timerDone

  const speechTeamColor = hasN
    ? "bg-red-500 dark:bg-red-400"
    : hasA
      ? "bg-blue-500 dark:bg-blue-400"
      : "bg-blue-500 dark:bg-blue-400"

  const totalSpeechTimeMs = resetTime

  // Emit speech-timer-tick events when sync is on and timer is running
  // (placed after totalSpeechTimeMs is defined)
  useEffect(() => {
    if (!speechSyncEnabled || timerState.name !== "running") {
      window.dispatchEvent(
        new CustomEvent("speech-timer-tick", {
          detail: { speechName, elapsedMs: 0, totalMs: totalSpeechTimeMs, syncEnabled: false },
        }),
      )
      return
    }

    const elapsedMs = totalSpeechTimeMs - time
    window.dispatchEvent(
      new CustomEvent("speech-timer-tick", {
        detail: { speechName, elapsedMs, totalMs: totalSpeechTimeMs, syncEnabled: true },
      }),
    )
  }, [time, timerState.name, speechSyncEnabled, speechName, totalSpeechTimeMs])

  const progressPercent = totalSpeechTimeMs > 0
    ? Math.min(1, Math.max(0, (totalSpeechTimeMs - time) / totalSpeechTimeMs))
    : 0
  const progressActive = timerState.name === "running" && totalSpeechTimeMs > 0
  const indicatorWidthPercent = progressActive
    ? Math.min(Math.max(progressPercent * 100, 2), 100)
    : 0

  const outcomeResponses = useAiOutcomeResponsesAction(speechName)
  const youtubeSpeech = useYouTubeSpeechAction(speechName, undefined, recordingRoundId)
  const clarityRequest = useClarityRequestAction(speechName)

  const recordingMenu = (labeled: boolean) => (
      <SpeechRecordingMenu
        actions={clarityRequest ? [clarityRequest, outcomeResponses.action] : [outcomeResponses.action]}
        uploadActions={[youtubeSpeech.action]}
        speechName={speechName}
        speechLabel={speechLabel}
        micDeviceId={micDeviceId}
        onMicDeviceChange={setMicDeviceId}
        recordingEnabled={recordingEnabled}
        onRecordingEnabledChange={setRecordingEnabled}
        onResetSpeechTime={() => {
          setTime(resetTime)
          setTimerState({ name: "paused" })
        }}
        onSwitchToCrossX={() => {
          const crossXTime = 3 * 60 * 1000
          setTime(crossXTime)
          setResetTime(crossXTime)
          setTimerState({ name: "paused" })
        }}
        onResetPrepTimers={onResetPrepTimers}
        roundId={currentRound ? String(currentRound.id) : undefined}
        onDeleteRecording={hasRecording ? deleteRecording : undefined}
        recordingKey={hasRecording ? speechRecordingKey(speechName, currentRound ? String(currentRound.id) : undefined) : undefined}
        participantEmails={participantEmails}
        roundRecording={roundRecording}
        triggerLabel={labeled ? "Mic & recording" : undefined}
        inHeader={true}
      />
  )

  return (
    <div className="flex flex-col w-full h-full overflow-hidden py-1 px-2 gap-0.5">
      {/* Top edge bar: seekable recording progress when playing, timer progress otherwise */}
      {isRecordingPlaying ? (
        <div
          ref={progressBarPortalRef}
          className="relative w-full h-[5px] rounded-full bg-border/40 overflow-hidden cursor-pointer"
        />
      ) : (
        <div className="w-full h-[5px] rounded-full bg-border/40 overflow-hidden">
          <div
            className={cn("h-full rounded-full transition-all duration-200 ease-linear", speechTeamColor)}
            style={{ width: `${indicatorWidthPercent}%`, opacity: indicatorWidthPercent === 0 ? 0 : 1 }}
            aria-hidden="true"
          />
        </div>
      )}
      {/* Main row: name · word count · timer & controls. The recording player
          gets its own row below so nothing is squeezed on top of the timer in
          a narrow sidebar. */}
      <div className="flex items-center gap-1 w-full min-w-0">
        {/* Mobile sidebar hamburger */}
        {onMobileMenuClick && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onMobileMenuClick}
            className="h-6 w-6 shrink-0"
            aria-label="Open menu"
          >
            <Menu className="h-3.5 w-3.5" />
          </Button>
        )}

        {/* Speech name with navigation */}
        <div className="flex items-center gap-0.5 min-w-0 flex-1">
          {onNavigatePrev && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onNavigatePrev}
              disabled={!canNavigatePrev}
              className="h-6 w-6"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
          )}
          <span
            className={`text-sm font-semibold ${hasN
              ? "text-red-600 dark:text-red-400"
              : hasA
                ? "text-blue-600 dark:text-blue-400"
                : ""
              }`}
          >
            {speechName}
          </span>
          <SpeechDocLinkPicker flow={currentFlow} speechName={speechName} link={wordStats.link} />
          {onNavigateNext && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onNavigateNext}
              disabled={!canNavigateNext}
              className="h-6 w-6"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>

        {/* Words read from the speech doc (and spoken, once recorded) */}
        <SpeechWordStats
          speechName={speechName}
          stats={wordStats.stats}
          spoken={wordStats.spoken}
          sourceLabel={wordStats.error ?? wordStats.sourceLabel}
        />

        {/* ── Timer & Controls ── */}
        <div className="flex items-center gap-1 shrink-0">
          {!hideTimer && (
            <div className="scale-[0.8] origin-right translate-x-1">
              <SpeechTimer
                speeches={debateStyle?.timerSpeeches || []}
                resetTimeIndex={safeSpeechIndex}
                time={time}
                state={timerState as any}
                onTimeChange={setTime}
                onStateChange={(state) => setTimerState(state as any)}
                onResetTimeIndexChange={() => { }}
                hideMicSelector={true}
                compact={true}
                micDeviceId={micDeviceId}
                onMicDeviceIdChange={setMicDeviceId}
                recordingEnabled={recordingEnabled}
                onRecordingEnabledChange={setRecordingEnabled}
                speechLabel={speechName}
                roundId={recordingRoundId}
              />
            </div>
          )}

          {/* Quote and View Mode Toggles */}
          {onQuoteViewToggle && onViewModeChange && (
            <div className="flex items-center gap-0.5 ml-0 shrink-0">
              <Button
                variant={quoteView ? "default" : "ghost"}
                size="icon"
                onClick={onQuoteViewToggle}
                className="h-6 w-6 shrink-0"
                title={quoteView ? "Disable Quote View" : "Enable Quote View"}
              >
                <Quote className="h-3.5 w-3.5" />
              </Button>
              {/* Speech-sync: highlight cards as timer progresses */}
              {/* <Button
                variant={speechSyncEnabled ? "default" : "ghost"}
                size="icon"
                onClick={() => setSpeechSyncEnabled((v) => !v)}
                className={cn(
                  "h-6 w-6 shrink-0",
                  speechSyncEnabled && timerState.name === "running" && "animate-pulse",
                )}
                title={speechSyncEnabled ? "Disable speech-sync highlighting" : "Enable speech-sync: cards highlight as you speak"}
              >
                <Radio className="h-3.5 w-3.5" />
              </Button> */}
              <div className="shrink-0 scale-[0.85] origin-left ml-0.5">
                <ViewModeSelector value={viewMode} onChange={onViewModeChange} size="sm" />
              </div>
            </div>
          )}

          {/* Speech menu — ellipsis dropdown; hidden when a shared external
              menu (e.g. SpeechControlsTopBar) already covers this speech. */}
          {showRecordingMenu && recordingMenuPlacement === "inline" && (
            <div className="shrink-0 scale-[0.8]">{recordingMenu(false)}</div>
          )}
        </div>
      </div>

      {/* Recording playback on its own full-width row (renders nothing until
          a recording exists, so the row collapses via `empty:hidden`) */}
      <div className="w-full min-w-0 empty:hidden">
         <SpeechRecordingPlayer
            speechName={speechName}
            className="w-full"
            roundId={currentRound ? String(currentRound.id) : undefined}
            progressBarPortalRef={progressBarPortalRef}
           onPlayingChange={handleRecordingPlayingChange}
           onResetSpeechTime={() => {
             setTime(resetTime)
             setTimerState({ name: "paused" })
           }}
           onSwitchToCrossX={() => {
             // Set to 3 minutes (180,000 ms)
             const crossXTime = 3 * 60 * 1000
             setTime(crossXTime)
             setResetTime(crossXTime)
             setTimerState({ name: "paused" })
           }}
           onResetPrepTimers={onResetPrepTimers}
           micDeviceId={micDeviceId}
           onMicDeviceChange={setMicDeviceId}
           recordingEnabled={recordingEnabled}
           onRecordingEnabledChange={setRecordingEnabled}
           hideInlineMenu={true}
           uploadActions={[youtubeSpeech.action]}
         />
      </div>

      {showRecordingMenu && outcomeResponses.dialog}
      {showRecordingMenu && youtubeSpeech.dialog}

      {/* Recording menu on its own row under the speech (round sidebar) */}
      {showRecordingMenu && recordingMenuPlacement === "below" && (
        <div className="flex items-center gap-1 w-full min-w-0 border-t border-border/60 pt-0.5">
          {recordingMenu(true)}
        </div>
      )}
    </div>
  )
}
