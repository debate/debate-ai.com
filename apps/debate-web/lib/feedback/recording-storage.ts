/**
 * @fileoverview Optional screen recordings attached to site feedback.
 * Reuses the `ROUND_RECORDINGS` R2 binding under a dedicated
 * `site-feedback/` prefix so guests and signed-in senders can attach a short
 * tab/window capture without a new bucket. Admins read the object through
 * `GET /api/admin/feedback/recording`.
 *
 * @module lib/feedback/recording-storage
 */

import {
  FEEDBACK_RECORDING_MAX_BYTES,
  feedbackRecordingExtension,
  isFeedbackRecordingContentType,
} from "@debate-ai/webview/lib/feedback/screen-recording";
import {
  getRoundRecordingsBucket,
  type RoundRecordingsBucket,
} from "@/lib/round-recordings/storage";

export const SITE_FEEDBACK_RECORDING_PREFIX = "site-feedback/";

/** Largest recording the feedback route accepts. */
export { FEEDBACK_RECORDING_MAX_BYTES };

/** The R2 bucket used for feedback recordings, or null when unbound. */
export function getFeedbackRecordingsBucket(): RoundRecordingsBucket | null {
  return getRoundRecordingsBucket();
}

/** Whether `key` is a feedback recording object this feature owns. */
export function isFeedbackRecordingKey(key: string): boolean {
  if (!key.startsWith(SITE_FEEDBACK_RECORDING_PREFIX)) return false;
  const name = key.slice(SITE_FEEDBACK_RECORDING_PREFIX.length);
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}\.(webm|mp4)$/i.test(name) && !name.includes("..");
}

/** Builds an R2 key for a new feedback recording. */
export function feedbackRecordingKey(mimeType: string): string {
  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
  return `${SITE_FEEDBACK_RECORDING_PREFIX}${id}.${feedbackRecordingExtension(mimeType)}`;
}

/**
 * Stores a feedback screen recording. Returns the object key, or null when
 * the bucket is unbound (caller should soft-skip the attachment).
 */
export async function putFeedbackRecording(
  body: ArrayBuffer,
  contentType: string,
): Promise<{ key: string } | { error: string; status: number } | { skipped: true }> {
  if (body.byteLength === 0) return { error: "Empty recording.", status: 400 };
  if (body.byteLength > FEEDBACK_RECORDING_MAX_BYTES) {
    return { error: "Screen recording is too large (25 MB max).", status: 413 };
  }
  if (!isFeedbackRecordingContentType(contentType)) {
    return { error: "Screen recording must be a WebM or MP4 video.", status: 415 };
  }
  const bucket = getFeedbackRecordingsBucket();
  if (!bucket) return { skipped: true };
  const key = feedbackRecordingKey(contentType);
  await bucket.put(key, body, { httpMetadata: { contentType } });
  return { key };
}

/** Deletes a feedback recording when present; ignores missing objects. */
export async function deleteFeedbackRecording(key: string | null | undefined): Promise<void> {
  if (!key || !isFeedbackRecordingKey(key)) return;
  const bucket = getFeedbackRecordingsBucket();
  if (!bucket || typeof (bucket as { delete?: unknown }).delete !== "function") return;
  try {
    await (bucket as RoundRecordingsBucket & { delete: (k: string) => Promise<unknown> }).delete(key);
  } catch {
    // Best-effort cleanup when deleting the D1 row.
  }
}

/** Loads a feedback recording for an admin download. */
export async function getFeedbackRecording(
  key: string,
): Promise<{ body: ReadableStream; size: number; contentType: string } | null> {
  if (!isFeedbackRecordingKey(key)) return null;
  const bucket = getFeedbackRecordingsBucket();
  if (!bucket) return null;
  const object = await bucket.get(key);
  if (!object) return null;
  return {
    body: object.body,
    size: object.size,
    contentType: object.httpMetadata?.contentType || "video/webm",
  };
}
