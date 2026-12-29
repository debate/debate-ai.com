/**
 * @fileoverview Tracks whether a saved recording exists for a speech (and its
 * duration), reading from the same `debate-recording-<speech>` localStorage
 * entries that `SpeechRecordingPlayer` writes, and refreshing whenever a
 * recording is saved anywhere in the app.
 *
 * @module hooks/useSpeechRecordingStatus
 */

"use client"

import { useCallback, useEffect, useState } from "react"
import { clearSpokenTranscript, speechRecordingKey } from "@debate-ai/timer/src/recorder/spoken-words-store"

const RECORDING_KEY_PREFIX = "debate-recording-"

function getRecordingDurationSeconds(speechName: string, roundId?: string): number | null {
  try {
    const raw = localStorage.getItem(speechRecordingKey(speechName, roundId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as { durationSeconds?: number }
    return parsed.durationSeconds ?? null
  } catch {
    return null
  }
}

function hasRecordingFor(speechName: string, roundId?: string): boolean {
  return localStorage.getItem(speechRecordingKey(speechName, roundId)) !== null
}

export function useSpeechRecordingStatus(speechName: string, roundId?: string) {
  const [recordingDurationSec, setRecordingDurationSec] = useState<number | null>(() =>
    typeof window !== "undefined" ? getRecordingDurationSeconds(speechName, roundId) : null
  )
  const [hasRecording, setHasRecording] = useState(() => {
    if (typeof window === "undefined") return false
    return hasRecordingFor(speechName, roundId)
  })

  useEffect(() => {
    const refresh = () => {
      setRecordingDurationSec(getRecordingDurationSeconds(speechName, roundId))
      setHasRecording(hasRecordingFor(speechName, roundId))
    }
    refresh()
    window.addEventListener("debate-recording-saved", refresh)
    return () => window.removeEventListener("debate-recording-saved", refresh)
  }, [speechName, roundId])

  const deleteRecording = useCallback((key: string) => {
    localStorage.removeItem(key)
    // The spoken-word count belongs to the recording it was transcribed from.
    if (key.startsWith(RECORDING_KEY_PREFIX)) {
      const rest = key.slice(RECORDING_KEY_PREFIX.length)
      const colon = rest.indexOf(":")
      if (colon !== -1) clearSpokenTranscript(rest.slice(colon + 1), rest.slice(0, colon))
      else clearSpokenTranscript(rest)
    }
    setHasRecording(false)
    setRecordingDurationSec(null)
    window.dispatchEvent(new CustomEvent("debate-recording-saved"))
  }, [])

  return { hasRecording, recordingDurationSec, deleteRecording }
}
