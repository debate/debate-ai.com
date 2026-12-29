/**
 * @fileoverview What a debater actually said in each speech, as transcribed
 * by the browser's speech recognition while the speech timer records (see
 * `hooks/useSpeechRecorder.ts`). Stored beside the audio recording under
 * the same per-speech naming (`debate-spoken-{speechName}` next to
 * `debate-recording-{speechName}`), so the timer bar can compare "words
 * spoken" with the words read from the speech doc.
 *
 * When a recording belongs to a round, the keys are scoped by that round:
 * `debate-spoken-{roundId}:{speechName}` next to
 * `debate-recording-{roundId}:{speechName}`. Reads resolve the round's
 * own entry first and fall back to the unscoped one, so recordings that
 * name no round keep working.
 *
 * Pure localStorage helpers; each write fires {@link SPOKEN_WORDS_EVENT} so
 * mounted widgets refresh without polling.
 *
 * @module recorder/spoken-words-store
 */

import { countWords } from "../formats/word-count-format"

export const SPOKEN_WORDS_EVENT = "debate-spoken-words-updated"

/** Prefix of the audio-recording localStorage keys. */
export const RECORDING_KEY_PREFIX = "debate-recording-"

/** One recognized stretch of speech and where it falls in the recording. */
export interface SpokenSegment {
  text: string
  /** Seconds into the (merged) recording where the segment starts. */
  start: number
  /** Seconds into the recording where it was recognized as finished. */
  end: number
}

export interface SpokenTranscript {
  speechName: string
  /** Everything recognized so far, segments joined by spaces. */
  text: string
  wordCount: number
  updatedAt: string
  /** Timed segments, for captions — absent on transcripts saved before timings were kept. */
  segments?: SpokenSegment[]
}

/**
 * Key of a speech's audio recording: `debate-recording-{speechName}`, or
 * `debate-recording-{roundId}:{speechName}` in a round.
 */
export function speechRecordingKey(speechName: string, roundId?: string): string {
  return roundId ? `${RECORDING_KEY_PREFIX}${roundId}:${speechName}` : `${RECORDING_KEY_PREFIX}${speechName}`
}

/**
 * Key of a speech's spoken transcript: `debate-spoken-{speechName}`, or
 * `debate-spoken-{roundId}:{speechName}` in a round.
 */
export function spokenTranscriptKey(speechName: string, roundId?: string): string {
  return roundId ? `debate-spoken-${roundId}:${speechName}` : `debate-spoken-${speechName}`
}

/** A saved audio recording (the audio is a data URL). */
export interface SpeechRecording {
  speechName: string
  speechLabel: string
  recordedAt: string
  audio: string
  durationSeconds?: number
}

function storage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage
  } catch {
    return undefined
  }
}

function notify(speechName: string) {
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent(SPOKEN_WORDS_EVENT, { detail: { speechName } }))
}

function isSegment(value: unknown): value is SpokenSegment {
  const v = value as SpokenSegment | null
  return !!v && typeof v.text === "string" && Number.isFinite(v.start) && Number.isFinite(v.end)
}

function parseRecording(raw: string): SpeechRecording | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SpeechRecording>
    if (!parsed || typeof parsed.speechName !== "string" || typeof parsed.audio !== "string") return null
    return {
      speechName: parsed.speechName,
      speechLabel: typeof parsed.speechLabel === "string" ? parsed.speechLabel : parsed.speechName,
      recordedAt: typeof parsed.recordedAt === "string" ? parsed.recordedAt : "",
      audio: parsed.audio,
      ...(typeof parsed.durationSeconds === "number" ? { durationSeconds: parsed.durationSeconds } : {}),
    }
  } catch {
    return null
  }
}

/**
 * The saved audio recording for `speechName`, reading this round's entry
 * first (`speechRecordingKey(speechName, roundId)`) and falling back to
 * the unscoped one, so recordings that name no round keep working.
 */
export function loadSpeechRecording(speechName: string, roundId?: string): SpeechRecording | null {
  if (roundId) {
    const scopedRaw = storage()?.getItem(speechRecordingKey(speechName, roundId))
    if (scopedRaw) return parseRecording(scopedRaw)
  }
  const raw = storage()?.getItem(speechRecordingKey(speechName))
  return raw ? parseRecording(raw) : null
}

/** Whether a recording for `speechName` is saved (this round's first). */
export function hasSpeechRecording(speechName: string, roundId?: string): boolean {
  return loadSpeechRecording(speechName, roundId) !== null
}

/** Removes the recording for `speechName`, this round's entry when `roundId` is given. */
export function removeSpeechRecording(speechName: string, roundId?: string): void {
  try {
    storage()?.removeItem(speechRecordingKey(speechName, roundId))
  } catch {
    /* ignore */
  }
}

export function loadSpokenTranscript(speechName: string, roundId?: string): SpokenTranscript | null {
  // This round's transcript first, then the unscoped one (legacy recordings).
  const raw = (roundId ? storage()?.getItem(spokenTranscriptKey(speechName, roundId)) : undefined) ?? storage()?.getItem(spokenTranscriptKey(speechName))
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<SpokenTranscript>
    if (typeof parsed.text !== "string") return null
    return {
      speechName,
      text: parsed.text,
      wordCount: typeof parsed.wordCount === "number" ? parsed.wordCount : countWords(parsed.text),
      updatedAt: parsed.updatedAt ?? "",
      ...(Array.isArray(parsed.segments) ? { segments: parsed.segments.filter(isSegment) } : {}),
    }
  } catch {
    return null
  }
}

/** Words spoken in `speechName` so far, 0 when nothing was transcribed. */
export function loadSpokenWordCount(speechName: string, roundId?: string): number {
  return loadSpokenTranscript(speechName, roundId)?.wordCount ?? 0
}

/**
 * Appends a recognized segment — a resumed recording keeps adding to the
 * same speech, matching how the audio recording is merged segment by segment.
 * When `timing` is given (seconds into the recording) the segment is also
 * kept with its times, which the captions ticker uses to sync words to audio.
 * With `roundId`, the transcript is saved under this round's key.
 */
export function appendSpokenSegment(
  speechName: string,
  segment: string,
  timing?: { start: number; end: number },
  roundId?: string,
): SpokenTranscript | null {
  const trimmed = segment.trim()
  if (!trimmed) return loadSpokenTranscript(speechName, roundId)
  const previous = loadSpokenTranscript(speechName, roundId)
  const text = previous?.text ? `${previous.text} ${trimmed}` : trimmed
  const next: SpokenTranscript = {
    speechName,
    text,
    wordCount: countWords(text),
    updatedAt: new Date().toISOString(),
  }
  if (timing || previous?.segments) {
    next.segments = [...(previous?.segments ?? [])]
    if (timing) next.segments.push({ text: trimmed, start: timing.start, end: Math.max(timing.start, timing.end) })
  }
  try {
    storage()?.setItem(spokenTranscriptKey(speechName, roundId), JSON.stringify(next))
  } catch (e) {
    console.warn("Could not save spoken transcript:", e)
    return previous
  }
  notify(speechName)
  return next
}

export function clearSpokenTranscript(speechName: string, roundId?: string): void {
  try {
    storage()?.removeItem(spokenTranscriptKey(speechName, roundId))
  } catch {
    /* ignore */
  }
  notify(speechName)
}
