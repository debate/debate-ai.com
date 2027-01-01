/**
 * @fileoverview Global topbar hosting the speech view/layout controls that
 * used to live inside each per-speech {@link SpeechHeaderBar} — quote view,
 * markdown view mode, single/split layout, the recording ellipsis menu, and
 * the "open speech document" button. Rendered once at the top of the page
 * instead of being duplicated across every speech's own header bar.
 *
 * The recording menu moves into the round sidebar, under the selected speech,
 * and the view controls ({@link SpeechViewControls}) move above the sidebar's
 * speech list, whenever the sidebar shows that round (see `LiveRoundGroup`),
 * so they only render here otherwise (no round, or the mobile layout). On a
 * desktop round with those controls in the sidebar and no host
 * `leadingActions`, this bar is omitted so the editor sits flush under the
 * app chrome.
 * @module layout/SpeechControlsTopBar
 */

"use client"

import type { ReactNode } from "react"
import { useState } from "react"
import type { ViewMode } from "../types/debate-flow"
import { DateRangeSelector, type DateRange } from "./DateRangeSelector"
import { SpeechRecordingMenu } from "@debate-ai/timer/src/recorder/SpeechRecordingPlayer"
import { useAiOutcomeResponsesAction } from "../dialogs/AiOutcomeResponsesDialog"
import { useYouTubeSpeechAction } from "../dialogs/YouTubeSpeechDialog"
import { useClarityRequestAction } from "../hooks/useClarityRequests"

export interface SpeechControlsTopBarProps {
  /** The speech these controls apply to, e.g. "1AR". */
  speechName: string
  /** Active view mode applied to the markdown editor. */
  viewMode: ViewMode
  /** Whether the quote view overlay is currently active. */
  quoteView: boolean
  /** Handler called when the user selects a different view mode. */
  onViewModeChange: (mode: ViewMode) => void
  /** Handler called when the quote view toggle button is clicked. */
  onQuoteViewToggle: () => void
  /** Current layout mode: a single active speech pane, or both shown side-by-side. */
  layoutMode: "single" | "split"
  /** Handler called when the layout toggle button is clicked. */
  onToggleLayoutMode: () => void
  /** Handler called when the "open speech document" button is clicked. */
  onOpenSpeechPanel: (speech: string) => void
  /** Selected microphone device ID. */
  micDeviceId?: string
  /** Callback when the microphone device changes. */
  onMicDeviceChange: (deviceId: string) => void
  /** Whether recording is enabled. */
  recordingEnabled: boolean
  /** Callback when the recording-enabled flag changes. */
  onRecordingEnabledChange: (enabled: boolean) => void
  /** Callback to reset the speech timer to its default. */
  onResetSpeechTime: () => void
  /** Callback to switch the speech timer to Cross-X (3 min). */
  onSwitchToCrossX: () => void
  /** Callback to reset prep timers to their defaults. */
  onResetPrepTimers?: () => void
  /** Whether a saved recording exists for this speech. */
  hasRecording: boolean
  /** Callback to delete the saved recording. */
  onDeleteRecording: (key: string) => void
  /** localStorage key for the saved recording, when one exists. */
  recordingKey?: string
  /** Emails to notify via the recording menu's "Share with Opponents" — see `round/round-recording-share.ts`. */
  participantEmails?: string[]
  /** The round "Join round recording" joins; see `round/round-recording-items.ts`. */
  roundRecording?: {
    roundId: string
    items: Array<{ key: string; label: string }>
    loadSpeechDoc?: (speechKey: string) => Promise<string | null>
  }
  /** Whether to render the recording menu here — false when the round sidebar already shows it under the speech. */
  showRecordingMenu?: boolean
  /** Whether to render the view controls here — false when the round sidebar shows them above its speeches. */
  showViewControls?: boolean
  /** Host-supplied controls rendered first in the bar. */
  leadingActions?: ReactNode
}

/**
 * Persistent topbar for speech view/layout/recording controls, spanning the
 * full width of the page above the sidebar and main content area.
 *
 * Height matches the h-7 icon buttons with no extra vertical padding, so an
 * open desktop round (view and recording controls already in the sidebar)
 * does not keep an empty padded strip above the editor. When nothing would
 * render — no host `leadingActions`, view controls hidden, recording menu
 * hidden — the bar is omitted entirely.
 */
export function SpeechControlsTopBar({
  speechName,
  micDeviceId,
  onMicDeviceChange,
  recordingEnabled,
  onRecordingEnabledChange,
  onResetSpeechTime,
  onSwitchToCrossX,
  onResetPrepTimers,
  hasRecording,
  onDeleteRecording,
  recordingKey,
  participantEmails,
  roundRecording,
  showRecordingMenu = true,
  showViewControls = true,
  leadingActions,
}: SpeechControlsTopBarProps) {
  // `undefined` (not `null`) until the viewer picks dates: DateRangeSelector
  // only falls back to its default range for a missing value, and reads
  // `value.from` on first render, so `null` crashed the whole top bar.
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined)
  const outcomeResponses = useAiOutcomeResponsesAction(speechName)
  const youtubeSpeech = useYouTubeSpeechAction(speechName)
  const clarityRequest = useClarityRequestAction(speechName)
  // Desktop rounds park the view and recording controls in the sidebar, so
  // this bar is empty unless the host still supplies leadingActions.
  if (!leadingActions && !showViewControls && !showRecordingMenu) return null
  return (
    <div className="flex items-center justify-end gap-0.5 w-full h-7 px-1 border-b border-border bg-[var(--background)] shrink-0">
      {leadingActions}

      <DateRangeSelector
        value={dateRange ?? undefined}
        onChange={setDateRange}
      />

      {showRecordingMenu && (
        <SpeechRecordingMenu
          actions={clarityRequest ? [clarityRequest, outcomeResponses.action] : [outcomeResponses.action]}
          uploadActions={[youtubeSpeech.action]}
          speechName={speechName}
          speechLabel={speechName}
          micDeviceId={micDeviceId}
          onMicDeviceChange={onMicDeviceChange}
          recordingEnabled={recordingEnabled}
          onRecordingEnabledChange={onRecordingEnabledChange}
          onResetSpeechTime={onResetSpeechTime}
          onSwitchToCrossX={onSwitchToCrossX}
          onResetPrepTimers={onResetPrepTimers}
          onDeleteRecording={hasRecording ? onDeleteRecording : undefined}
          recordingKey={recordingKey}
          participantEmails={participantEmails}
          roundRecording={roundRecording}
          inHeader={true}
        />
      )}
      {showRecordingMenu && outcomeResponses.dialog}
      {showRecordingMenu && youtubeSpeech.dialog}
    </div>
  )
}
