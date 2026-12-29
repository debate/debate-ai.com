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
import { clearSpokenTranscript } from "@debate-ai/timer/src/recorder/spoken-words-store"

const RECORDING_KEY_PREFIX = "debate-recording-"

function getRecordingDurationSeconds(speechName: string): number | null {
  try {
    const raw = localStorage.getItem(`debate-recording-${speechName}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { durationSeconds?: number }
    return parsed.durationSeconds ?? null
  } catch {
    return null
  }
}

export function useSpeechRecordingStatus(speechName: string, roundId?: string) {
  const [recordingDurationSec, setRecordingDurationSec] = useState<number | null>(() =>
    typeof window !== "undefined" ? getRecordingDurationSeconds(speechName, roundId) : null
  )
  const [hasRecording, setHasRecording] = useState(() => {
    if (typeof window === "undefined") return false
    return localStorage.getItem(`debate-recording-${speechName}`) !== null
  })

  useEffect(() => {
    const refresh = () => {
      setRecordingDurationSec(getRecordingDurationSeconds(speechName))
      setHasRecording(localStorage.getItem(`debate-recording-${speechName}`) !== null)
    }
    refresh()
    window.addEventListener("debate-recording-saved", refresh)
    return () => window.removeEventListener("debate-recording-saved", refresh)
  }, [speechName])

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
