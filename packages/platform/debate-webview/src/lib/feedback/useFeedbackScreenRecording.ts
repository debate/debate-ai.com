/**
 * @fileoverview Records a browser tab or window for the Feedback dialog.
 * Caps at {@link FEEDBACK_RECORDING_MAX_SECONDS} (auto-stop) and exposes
 * stop / discard so the finished blob can ride along on submit.
 *
 * @module lib/feedback/useFeedbackScreenRecording
 */

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  FEEDBACK_RECORDING_MAX_SECONDS,
  FEEDBACK_RECORDING_VIDEO_BITS_PER_SECOND,
  canRecordFeedbackScreen,
  pickFeedbackRecordingMimeType,
} from "./screen-recording";

export type FeedbackRecordingPhase = "idle" | "starting" | "recording" | "ready";

export interface FeedbackScreenRecording {
  supported: boolean;
  phase: FeedbackRecordingPhase;
  /** Elapsed seconds while recording (or the finished length when ready). */
  elapsedSeconds: number;
  blob: Blob | null;
  error: string | null;
  start: () => Promise<void>;
  stop: () => void;
  discard: () => void;
}

interface ActiveCapture {
  recorder: MediaRecorder;
  stream: MediaStream;
  chunks: Blob[];
  startedAt: number;
}

/**
 * Screen capture for the Feedback dialog. Pass `active={open}` so closing the
 * dialog stops tracks and clears a draft recording.
 */
export function useFeedbackScreenRecording(active: boolean): FeedbackScreenRecording {
  const [supported] = useState(() => canRecordFeedbackScreen());
  const [phase, setPhase] = useState<FeedbackRecordingPhase>("idle");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const activeRef = useRef<ActiveCapture | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Ignore onstop from a discarded / superseded recorder.
  const generationRef = useRef(0);

  const clearTimers = useCallback(() => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
    if (autoStopRef.current) {
      clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
  }, []);

  const stopTracks = useCallback((stream: MediaStream | null | undefined) => {
    stream?.getTracks().forEach((track) => track.stop());
  }, []);

  const finishRecorder = useCallback(
    (capture: ActiveCapture, generation: number) => {
      clearTimers();
      const mime = capture.recorder.mimeType || pickFeedbackRecordingMimeType() || "video/webm";
      const next = capture.chunks.length > 0 ? new Blob(capture.chunks, { type: mime }) : null;
      stopTracks(capture.stream);
      if (activeRef.current === capture) activeRef.current = null;
      if (generation !== generationRef.current) return;
      const elapsed = Math.min(
        FEEDBACK_RECORDING_MAX_SECONDS,
        Math.max(0, (Date.now() - capture.startedAt) / 1000),
      );
      setElapsedSeconds(elapsed);
      if (next && next.size > 0) {
        setBlob(next);
        setPhase("ready");
      } else {
        setBlob(null);
        setPhase("idle");
        setError("Nothing was recorded. Try again and pick a tab or window.");
      }
    },
    [clearTimers, stopTracks],
  );

  const stop = useCallback(() => {
    const capture = activeRef.current;
    if (!capture) return;
    clearTimers();
    if (capture.recorder.state !== "inactive") {
      try {
        capture.recorder.stop();
      } catch {
        finishRecorder(capture, generationRef.current);
      }
    } else {
      finishRecorder(capture, generationRef.current);
    }
  }, [clearTimers, finishRecorder]);

  const discard = useCallback(() => {
    generationRef.current += 1;
    clearTimers();
    const capture = activeRef.current;
    activeRef.current = null;
    if (capture) {
      try {
        if (capture.recorder.state !== "inactive") capture.recorder.stop();
      } catch {
        // Already stopped.
      }
      stopTracks(capture.stream);
    }
    setBlob(null);
    setElapsedSeconds(0);
    setPhase("idle");
    setError(null);
  }, [clearTimers, stopTracks]);

  const start = useCallback(async () => {
    if (!supported) {
      setError("This browser can't record a tab or window.");
      return;
    }
    if (phase === "recording" || phase === "starting") return;
    setError(null);
    setBlob(null);
    setElapsedSeconds(0);
    setPhase("starting");
    generationRef.current += 1;
    const generation = generationRef.current;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: "browser" } as MediaTrackConstraints,
        audio: false,
      });
      if (generation !== generationRef.current) {
        stopTracks(stream);
        return;
      }
      const mimeType = pickFeedbackRecordingMimeType();
      const recorder = new MediaRecorder(
        stream,
        mimeType
          ? { mimeType, videoBitsPerSecond: FEEDBACK_RECORDING_VIDEO_BITS_PER_SECOND }
          : { videoBitsPerSecond: FEEDBACK_RECORDING_VIDEO_BITS_PER_SECOND },
      );
      const chunks: Blob[] = [];
      const capture: ActiveCapture = { recorder, stream, chunks, startedAt: Date.now() };
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = () => finishRecorder(capture, generation);
      // User clicked the browser's "Stop sharing" control.
      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (activeRef.current === capture && capture.recorder.state !== "inactive") {
          try {
            capture.recorder.stop();
          } catch {
            finishRecorder(capture, generation);
          }
        }
      });
      activeRef.current = capture;
      recorder.start(1000);
      setPhase("recording");
      tickRef.current = setInterval(() => {
        const elapsed = (Date.now() - capture.startedAt) / 1000;
        setElapsedSeconds(Math.min(FEEDBACK_RECORDING_MAX_SECONDS, elapsed));
      }, 250);
      autoStopRef.current = setTimeout(() => {
        if (activeRef.current === capture && capture.recorder.state !== "inactive") {
          try {
            capture.recorder.stop();
          } catch {
            finishRecorder(capture, generation);
          }
        }
      }, FEEDBACK_RECORDING_MAX_SECONDS * 1000);
    } catch (err) {
      if (generation !== generationRef.current) return;
      setPhase("idle");
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "AbortError") {
        setError(null);
        return;
      }
      setError("Could not start screen recording. Check browser permissions and try again.");
    }
  }, [finishRecorder, phase, stopTracks, supported]);

  useEffect(() => {
    if (!active) discard();
  }, [active, discard]);

  useEffect(
    () => () => {
      discard();
    },
    [discard],
  );

  return { supported, phase, elapsedSeconds, blob, error, start, stop, discard };
}
