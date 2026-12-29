/**
 * @fileoverview Tracks whether a saved recording exists for a speech of the
 * current round (and its duration), reading from the same localStorage
 * entries that `SpeechRecordingPlayer` writes: the round's own
 * `debate-recording-<round>:<speech>`, else `debate-recording-<speech>` for
 * one that names no round. Refreshes whenever a recording is saved anywhere
 * in the app.
 *
 * @module hooks/useSpeechRecordingStatus
 */

"use client"

import { useCallback, useEffect, useState } from "react"
import { clearSpokenTranscript, speechRecordingKey } from "@debate-ai/timer/src/recorder/spoken-words-store"

const RECORDING_KEY_PREFIX = "debate-recording-"

<<<<<<< HEAD
function getRecordingDurationSeconds(speechName: string, roundId?: string): number | null {
  try {
    const raw = localStorage.getItem(speechRecordingKey(speechName, roundId))
=======
/**
 * The key holding the speech's recording for this round: the round's own
 * entry (`debate-recording-{roundId}:{speech}`) first, else one that names
 * no round, or null when there is neither.
 */
function findRecordingKey(speechName: string, roundId?: string): string | null {
  if (typeof window === "undefined") return null
  try {
    const scoped = roundId ? speechRecordingKey(speechName, roundId) : null
    if (scoped && localStorage.getItem(scoped) !== null) return scoped
    const plain = speechRecordingKey(speechName)
    return localStorage.getItem(plain) !== null ? plain : null
  } catch {
    return null
  }
}

function getRecordingDurationSeconds(key: string | null): number | null {
  if (!key) return null
  try {
    const raw = localStorage.getItem(key)
>>>>>>> e560d65ce4ed06b078c054f5e9362a260e6aa6c6
    if (!raw) return null
    const parsed = JSON.parse(raw) as { durationSeconds?: number }
    return parsed.durationSeconds ?? null
  } catch {
    return null
  }
}

<<<<<<< HEAD
function hasRecordingFor(speechName: string, roundId?: string): boolean {
  return localStorage.getItem(speechRecordingKey(speechName, roundId)) !== null
}

=======
/**
 * @param speechName - The speech, e.g. `"1AC"`.
 * @param roundId - The round shown, so another round's recording isn't counted. Omit when no round is attached.
 */
>>>>>>> e560d65ce4ed06b078c054f5e9362a260e6aa6c6
export function useSpeechRecordingStatus(speechName: string, roundId?: string) {
  const [recordingKey, setRecordingKey] = useState<string | null>(() => findRecordingKey(speechName, roundId))
  const [recordingDurationSec, setRecordingDurationSec] = useState<number | null>(() =>
    getRecordingDurationSeconds(findRecordingKey(speechName, roundId)),
  )
<<<<<<< HEAD
  const [hasRecording, setHasRecording] = useState(() => {
    if (typeof window === "undefined") return false
    return hasRecordingFor(speechName, roundId)
  })

  useEffect(() => {
    const refresh = () => {
      setRecordingDurationSec(getRecordingDurationSeconds(speechName, roundId))
      setHasRecording(hasRecordingFor(speechName, roundId))
=======
  const hasRecording = recordingKey !== null

  useEffect(() => {
    const refresh = () => {
      const key = findRecordingKey(speechName, roundId)
      setRecordingKey(key)
      setRecordingDurationSec(getRecordingDurationSeconds(key))
>>>>>>> e560d65ce4ed06b078c054f5e9362a260e6aa6c6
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
    setRecordingKey(null)
    setRecordingDurationSec(null)
    window.dispatchEvent(new CustomEvent("debate-recording-saved"))
  }, [])

  return { hasRecording, recordingKey, recordingDurationSec, deleteRecording }
}
