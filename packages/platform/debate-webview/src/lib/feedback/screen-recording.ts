/**
 * @fileoverview Screen-capture helpers for the Settings Feedback dialog.
 * The dialog records a tab or window with `getDisplayMedia` for at most
 * {@link FEEDBACK_RECORDING_MAX_SECONDS}, then posts the WebM/MP4 blob as the
 * `recording` multipart field on `POST /api/feedback`.
 *
 * @module lib/feedback/screen-recording
 */

/** Longest capture the dialog keeps (auto-stop). */
export const FEEDBACK_RECORDING_MAX_SECONDS = 120;

/**
 * Largest recording accepted by the route. Two minutes at the dialog's
 * bitrate stays well under this; Workers still accept larger bodies.
 */
export const FEEDBACK_RECORDING_MAX_BYTES = 25 * 1024 * 1024;

/** Multipart field name for the screen recording on `POST /api/feedback`. */
export const FEEDBACK_RECORDING_FIELD = "recording";

/** Bitrate used when the browser allows a `MediaRecorder` option. */
export const FEEDBACK_RECORDING_VIDEO_BITS_PER_SECOND = 500_000;

/** Preferred `MediaRecorder` MIME types, first match wins. */
const PREFERRED_MIME_TYPES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
  "video/mp4",
] as const;

/** True when this browser can pick a tab/window and record it. */
export function canRecordFeedbackScreen(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getDisplayMedia
  );
}

/** First MIME type this browser's `MediaRecorder` accepts, if any. */
export function pickFeedbackRecordingMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return undefined;
  }
  return PREFERRED_MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
}

/** File extension for a recorded blob's MIME type. */
export function feedbackRecordingExtension(mimeType: string): string {
  const base = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (base === "video/mp4") return "mp4";
  return "webm";
}

/** `m:ss` for the dialog's elapsed / remaining readout. */
export function formatFeedbackRecordingClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** Whether a finished blob is an allowed screen-recording content type. */
export function isFeedbackRecordingContentType(value: string | null | undefined): boolean {
  if (!value) return false;
  return /^(video\/(webm|mp4)|application\/octet-stream)(;.*)?$/i.test(value);
}
