/**
 * @fileoverview Tracks whether a saved recording exists for a speech of the
 * current round (and its duration), reading from the same
 * `debate-recording-<speech>` localStorage entries that `SpeechRecordingPlayer`
 * writes, and refreshing whenever a recording is saved anywhere in the app.
 * A recording made in another round counts as none; when the round's own
 * recording was moved aside for another round, it is brought back
 * (`@debate-ai/timer`'s `speech-recording-store.ts`).
 *
 * @module hooks/useSpeechRecordingStatus
 */

"use client"

import { useCallback, useEffect, useState } from "react"
import { clearSpokenTranscript } from "@debate-ai/timer/src/recorder/spoken-words-store"
import {
  RECORDING_SAVED_EVENT,
  belongsToRound,
  readSpeechRecording,
  restoreRoundSpeech,
  speechRecordingKey,
} from "@debate-ai/timer/src/recorder/speech-recording-store"

const RECORDING_KEY_PREFIX = "debate-recording-"

/** The speech's saved recording for `roundId`; an unreadable one still counts, with no duration. */
function readStatus(speechName: string, roundId?: string): { has: boolean; duration: number | null } {
  if (typeof window === "undefined" || localStorage.getItem(speechRecordingKey(speechName)) === null) {
    return { has: false, duration: null }
  }
  const rec = readSpeechRecording(speechName)
  if (rec && !belongsToRound(rec, roundId)) return { has: false, duration: null }
  return { has: true, duration: rec?.durationSeconds ?? null }
}

/**
 * @param speechName - The speech, e.g. `"1AC"`.
 * @param roundId - The round shown; omit when no round is attached.
 */
export function useSpeechRecordingStatus(speechName: string, roundId?: string) {
  const [recordingDurationSec, setRecordingDurationSec] = useState<number | null>(() => readStatus(speechName, roundId).duration)
  const [hasRecording, setHasRecording] = useState(() => readStatus(speechName, roundId).has)

  useEffect(() => {
    const refresh = () => {
      const status = readStatus(speechName, roundId)
      setRecordingDurationSec(status.duration)
      setHasRecording(status.has)
    }
    refresh()
    void restoreRoundSpeech(speechName, roundId)
    window.addEventListener(RECORDING_SAVED_EVENT, refresh)
    return () => window.removeEventListener(RECORDING_SAVED_EVENT, refresh)
  }, [speechName, roundId])

  const deleteRecording = useCallback((key: string) => {
    localStorage.removeItem(key)
    // The spoken-word count belongs to the recording it was transcribed from.
    if (key.startsWith(RECORDING_KEY_PREFIX)) clearSpokenTranscript(key.slice(RECORDING_KEY_PREFIX.length))
    setHasRecording(false)
    setRecordingDurationSec(null)
    window.dispatchEvent(new CustomEvent(RECORDING_SAVED_EVENT))
  }, [])

  return { hasRecording, recordingDurationSec, deleteRecording }
}
