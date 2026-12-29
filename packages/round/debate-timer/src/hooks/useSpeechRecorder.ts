"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import grab from "grab-url"
import type { SpeechTimerState } from "../types"
import { getUserMedia } from "../recorder/media-devices"
import { RECORD_VIDEO_EVENT, readRecordVideo, saveClip, writeRecordVideo } from "../recorder/media-store"
import { appendSpokenSegment } from "../recorder/spoken-words-store"
import {
  RECORDING_SAVED_EVENT,
  belongsToRound,
  claimSpeechSlot,
  readSpeechRecording,
  recordingOwner,
  speechRecordingKey,
} from "../recorder/speech-recording-store"
import { getSpeechRecognitionConstructor } from "../timers/microphone-transcription"

/** Minimal Web Speech API shape (not in `lib.dom.d.ts`). */
interface LiveRecognition {
  continuous: boolean
  interimResults: boolean
  lang: string
  start: () => void
  stop: () => void
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
}

interface UseSpeechRecorderOptions {
  /** Timer state — recording starts/stops in sync with this */
  timerState: SpeechTimerState["state"]
  /** Name of the current speech (used as localStorage key) */
  currentSpeechName: string
  /** Display label for the recording (falls back to currentSpeechName) */
  speechLabel?: string
  /**
   * The round being recorded, saved with its audio, transcript and webcam
   * clips, so recording the same speech in another round starts a new
   * recording instead of adding to this one. Omit when no round is attached.
   */
  roundId?: string
  /** Controlled mic device ID */
  micDeviceId?: string
  /** Callback when mic device changes */
  onMicDeviceIdChange?: (id: string | undefined) => void
  /** Controlled recording-enabled state */
  recordingEnabled?: boolean
  /** Callback when recording-enabled changes */
  onRecordingEnabledChange?: (enabled: boolean) => void
  /**
   * Transcribe the speech with the browser's speech recognition while it
   * records, so the words actually spoken can be counted
   * (`recorder/spoken-words-store.ts`). Default true; a no-op in browsers
   * without `SpeechRecognition`.
   */
  transcribe?: boolean
}

/** Webcam clips stay small enough to upload: ~30 MB for an 8-minute speech. */
const VIDEO_BITS_PER_SECOND = 500_000

/** Fired on `window` when a speech's recording stops, with `{ speechName }` in `detail`. */
export const RECORDING_STOPPED_EVENT = "debate-recording-stopped"

/**
 * Decode a Blob into an AudioBuffer using a temporary AudioContext.
 */
async function decodeBlob(blob: Blob): Promise<AudioBuffer> {
  const arrayBuffer = await blob.arrayBuffer()
  const ctx = new AudioContext()
  try {
    return await ctx.decodeAudioData(arrayBuffer)
  } finally {
    void ctx.close()
  }
}

/**
 * Concatenate two AudioBuffers sequentially using OfflineAudioContext,
 * then re-encode the result into a valid WebM blob via MediaRecorder.
 */
async function mergeAudioBlobs(existing: Blob, newSegment: Blob): Promise<{ blob: Blob; durationSeconds: number }> {
  const [buf1, buf2] = await Promise.all([decodeBlob(existing), decodeBlob(newSegment)])
  const sampleRate = buf1.sampleRate
  const channels = Math.max(buf1.numberOfChannels, buf2.numberOfChannels)
  const totalLength = buf1.length + buf2.length
  const totalDuration = buf1.duration + buf2.duration

  const offline = new OfflineAudioContext(channels, totalLength, sampleRate)
  const src1 = offline.createBufferSource()
  src1.buffer = buf1
  src1.connect(offline.destination)
  src1.start(0)
  const src2 = offline.createBufferSource()
  src2.buffer = buf2
  src2.connect(offline.destination)
  src2.start(buf1.duration)
  const rendered = await offline.startRendering()

  const blob = await new Promise<Blob>((resolve) => {
    const liveCtx = new AudioContext({ sampleRate })
    const dest = liveCtx.createMediaStreamDestination()
    const src = liveCtx.createBufferSource()
    src.buffer = rendered
    src.connect(dest)
    const outChunks: Blob[] = []
    const recorder = new MediaRecorder(dest.stream)
    recorder.ondataavailable = (e) => { if (e.data.size > 0) outChunks.push(e.data) }
    recorder.onstop = () => {
      void liveCtx.close()
      resolve(new Blob(outChunks, { type: "audio/webm" }))
    }
    recorder.start()
    src.start()
    src.onended = () => recorder.stop()
  })
  return { blob, durationSeconds: totalDuration }
}

/** Length of the recording `roundId` already saved for `speechName`, in seconds (0 if none). */
function savedRecordingSeconds(speechName: string, roundId?: string): number {
  const saved = readSpeechRecording(speechName)
  const seconds = saved && belongsToRound(saved, roundId) ? saved.durationSeconds : undefined
  return typeof seconds === "number" && Number.isFinite(seconds) ? seconds : 0
}

export function useSpeechRecorder({
  timerState,
  currentSpeechName,
  speechLabel,
  roundId,
  micDeviceId: controlledMicDeviceId,
  onMicDeviceIdChange,
  recordingEnabled: controlledRecordingEnabled,
  onRecordingEnabledChange,
  transcribe = true,
}: UseSpeechRecorderOptions) {
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const recordedChunksRef = useRef<Blob[]>([])
  const recognitionRef = useRef<LiveRecognition | null>(null)
  const videoRecorderRef = useRef<MediaRecorder | null>(null)
  /** The speech being recorded right now, for the stopped event. */
  const activeSpeechRef = useRef<string | null>(null)
  /** A ref, so a round that loads mid-speech doesn't restart the recording. */
  const roundIdRef = useRef(roundId)
  roundIdRef.current = roundId
  const [recordVideo, setRecordVideoState] = useState(false)
  useEffect(() => {
    const sync = () => setRecordVideoState(readRecordVideo())
    sync()
    window.addEventListener(RECORD_VIDEO_EVENT, sync)
    return () => window.removeEventListener(RECORD_VIDEO_EVENT, sync)
  }, [])

  // Internal state (used when not controlled externally)
  const [internalRecordingEnabled, setInternalRecordingEnabled] = useState(false)
  const [, setIsActivelyRecording] = useState(false)
  const [internalMicDeviceId, setInternalMicDeviceId] = useState<string | undefined>(undefined)

  // Effective values: use controlled props if provided, otherwise fall back to internal state
  const isRecordingEnabled = controlledRecordingEnabled !== undefined ? controlledRecordingEnabled : internalRecordingEnabled
  const selectedMicDeviceId = controlledMicDeviceId !== undefined ? controlledMicDeviceId : internalMicDeviceId

  const setIsRecordingEnabled = (val: boolean) => {
    if (controlledRecordingEnabled === undefined) setInternalRecordingEnabled(val)
    onRecordingEnabledChange?.(val)
  }
  const setSelectedMicDeviceId = (id: string | undefined) => {
    if (controlledMicDeviceId === undefined) setInternalMicDeviceId(id)
    onMicDeviceIdChange?.(id)
  }

  /**
   * Save a new segment to localStorage, merging it with the recording this
   * round already has for the speech using proper audio decoding +
   * re-encoding. Another round's recording is never added to: the slot was
   * claimed for this round when recording started.
   */
  const saveRecordingToLocalStorage = useCallback((
    chunks: Blob[],
    speechName: string,
    label: string,
    recordedRoundId?: string,
  ) => {
    if (chunks.length === 0) return
    const newSegmentBlob = new Blob(chunks, { type: "audio/webm" })
    const key = speechRecordingKey(speechName)

    const persist = (finalBlob: Blob, durationSeconds?: number) => {
      const reader = new FileReader()
      reader.onloadend = () => {
        try {
          localStorage.setItem(key, JSON.stringify({
            speechName,
            speechLabel: label,
            recordedAt: new Date().toISOString(),
            audio: reader.result as string,
            durationSeconds,
            roundId: recordingOwner(recordedRoundId),
          }))
          window.dispatchEvent(new Event(RECORDING_SAVED_EVENT))
        } catch (e) {
          console.warn("Could not save recording to localStorage:", e)
        }
      }
      reader.readAsDataURL(finalBlob)
    }

    const existing = readSpeechRecording(speechName)
    // Only when IndexedDB couldn't take another round's recording is it still
    // here; replace it rather than join two rounds' audio.
    const existingRaw = existing && belongsToRound(existing, recordedRoundId) ? localStorage.getItem(key) : null
    if (existingRaw) {
      try {
        const existing = JSON.parse(existingRaw) as { audio: string }
        grab(existing.audio)
          .then((result) => result.data)
          .then((existingBlob) => mergeAudioBlobs(existingBlob, newSegmentBlob))
          .then(({ blob, durationSeconds }) => persist(blob, durationSeconds))
          .catch((err) => {
            console.warn("Merge failed, saving segment only:", err)
            decodeBlob(newSegmentBlob)
              .then((buf) => persist(newSegmentBlob, buf.duration))
              .catch(() => persist(newSegmentBlob))
          })
      } catch {
        persist(newSegmentBlob)
      }
    } else {
      decodeBlob(newSegmentBlob)
        .then((buf) => persist(newSegmentBlob, buf.duration))
        .catch(() => persist(newSegmentBlob))
    }
  }, [])

  /**
   * Start counting spoken words for `speechName`. Chrome ends continuous
   * recognition after a stretch of silence, so it is restarted until
   * {@link stopTranscription} clears the ref.
   *
   * Each final result is saved with its time in the recording, for captions:
   * the new audio is appended after the round's earlier recording of this
   * speech, so times start from that recording's saved length. Recognition
   * doesn't report word times, so a segment spans from the previous result
   * to now. `startedAt` is when the audio started recording.
   */
  const startTranscription = useCallback((speechName: string, recordedRoundId?: string, startedAt = Date.now()) => {
    if (!transcribe || typeof window === "undefined") return
    const Constructor = getSpeechRecognitionConstructor(window) as (new () => LiveRecognition) | undefined
    if (typeof Constructor !== "function") return
    const recognition = new Constructor()
    recognition.continuous = true
    recognition.interimResults = false
    recognition.lang = "en-US"
    const offset = savedRecordingSeconds(speechName, recordedRoundId)
    let lastEnd = offset
    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        if (!result.isFinal) continue
        const end = offset + (Date.now() - startedAt) / 1000
        appendSpokenSegment(speechName, result[0].transcript, { start: lastEnd, end }, { roundId: recordedRoundId })
        lastEnd = end
      }
    }
    recognition.onerror = (event) => {
      // "no-speech"/"aborted" are routine; anything else (e.g. permission)
      // stops transcription for this segment without touching the recording.
      if (event.error !== "no-speech" && event.error !== "aborted") recognitionRef.current = null
    }
    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return
      try {
        recognition.start()
      } catch {
        recognitionRef.current = null
      }
    }
    recognitionRef.current = recognition
    try {
      recognition.start()
    } catch {
      recognitionRef.current = null
    }
  }, [transcribe])

  const stopTranscription = useCallback(() => {
    const recognition = recognitionRef.current
    recognitionRef.current = null
    recognition?.stop()
  }, [])

  /**
   * Start microphone recording — and, with "Record webcam video" on, the
   * camera too, as a separate clip of the speech. A camera that can't be
   * opened falls back to audio only; timing never waits on either.
   */
  const startRecording = useCallback(async () => {
    try {
      recordedChunksRef.current = []
      const audio: MediaTrackConstraints | boolean = selectedMicDeviceId ? { deviceId: { exact: selectedMicDeviceId } } : true
      let stream: MediaStream
      let withVideo = false
      if (recordVideo) {
        try {
          stream = await getUserMedia({ audio, video: { width: 640, height: 360 } })
          withVideo = stream.getVideoTracks().length > 0
        } catch {
          stream = await getUserMedia({ audio })
        }
      } else {
        stream = await getUserMedia({ audio })
      }
      const speechName = currentSpeechName
      const recordedRoundId = roundIdRef.current
      const audioStream = withVideo ? new MediaStream(stream.getAudioTracks()) : stream
      const mr = new MediaRecorder(audioStream)
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) {
          recordedChunksRef.current.push(e.data)
        }
      }
      // Move another round's recording of this speech out of the way (and
      // this round's back in) while the microphone records.
      const claimed = claimSpeechSlot(speechName, recordedRoundId)
      mr.onstop = () => {
        const label = speechLabel ?? speechName
        const chunks = recordedChunksRef.current
        void claimed.then(() => saveRecordingToLocalStorage(chunks, speechName, label, recordedRoundId))
        stream.getTracks().forEach((t) => t.stop())
        setIsActivelyRecording(false)
      }
      if (withVideo) {
        const videoChunks: Blob[] = []
        const vr = new MediaRecorder(stream, { videoBitsPerSecond: VIDEO_BITS_PER_SECOND })
        vr.ondataavailable = (e) => { if (e.data.size > 0) videoChunks.push(e.data) }
        vr.onstop = () => {
          if (videoChunks.length) {
            void saveClip(speechName, "You", new Blob(videoChunks, { type: vr.mimeType || "video/webm" }), recordedRoundId)
          }
        }
        vr.start(1000)
        videoRecorderRef.current = vr
      }
      mr.start()
      const startedAt = Date.now()
      mediaRecorderRef.current = mr
      activeSpeechRef.current = speechName
      setIsActivelyRecording(true)
      void claimed.then(() => {
        // Not if the speech already stopped while the slot was being claimed.
        if (mediaRecorderRef.current === mr) startTranscription(speechName, recordedRoundId, startedAt)
      })
      window.dispatchEvent(
        new CustomEvent("debate-recording-started", { detail: { speechName, video: recordVideo, roundId: recordedRoundId } })
      )
    } catch (err) {
      console.warn("Microphone access denied or unavailable:", err)
    }
  }, [currentSpeechName, speechLabel, selectedMicDeviceId, recordVideo, saveRecordingToLocalStorage, startTranscription])

  /**
   * Stop microphone recording.
   */
  const stopRecording = useCallback(() => {
    stopTranscription()
    if (videoRecorderRef.current && videoRecorderRef.current.state !== "inactive") {
      videoRecorderRef.current.stop()
    }
    videoRecorderRef.current = null
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop()
      mediaRecorderRef.current = null
      window.dispatchEvent(new CustomEvent(RECORDING_STOPPED_EVENT, { detail: { speechName: activeSpeechRef.current } }))
      activeSpeechRef.current = null
    }
  }, [stopTranscription])

  /** Sync recording with timer state */
  useEffect(() => {
    if (!isRecordingEnabled) {
      stopRecording()
      return
    }
    if (timerState.name === "running") {
      startRecording()
    } else {
      stopRecording()
    }
  }, [timerState.name, isRecordingEnabled, startRecording, stopRecording])

  // Don't leave recognition listening after the timer unmounts.
  useEffect(() => stopTranscription, [stopTranscription])

  return {
    isRecordingEnabled,
    setIsRecordingEnabled,
    selectedMicDeviceId,
    setSelectedMicDeviceId,
    recordVideo,
    setRecordVideo: writeRecordVideo,
  }
}
