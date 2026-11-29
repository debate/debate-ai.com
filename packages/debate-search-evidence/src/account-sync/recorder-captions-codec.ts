/**
 * @fileoverview Adapts the speech recorder's captions toggle (`@debate-ai/timer`'s
 * `recorder/captions-preference.ts`, key `debate-recording-captions`) — one
 * flag, not an array — to the array-of-records shape `TOOL_RECORD_COLLECTIONS`
 * syncs, as a single record with a fixed id.
 *
 * The recorder stores `"1"` (captions on) or `"0"` (off), which `JSON.parse`
 * reads as the numbers `1` and `0`, so the stored form needs no upgrade: it is
 * read as-is and written back the same way. Anything else — a corrupt value,
 * or the `null` an empty merge writes — is no records, so it is never pushed
 * to the account and the recorder reads it as "off" (its default).
 *
 * Pure — no storage or network.
 *
 * @module account-sync/recorder-captions-codec
 */

/** The one record's id; there is a single captions toggle per account. */
export const RECORDER_CAPTIONS_RECORD_ID = "captions";

/** The one record this collection syncs. */
export interface RecorderCaptionsRecord {
  id: typeof RECORDER_CAPTIONS_RECORD_ID;
  on: boolean;
}

/** The parsed stored value as a flag, or `null` when it is neither "on" nor "off". */
function readStoredFlag(raw: unknown): boolean | null {
  if (raw === 1 || raw === "1" || raw === true) return true;
  if (raw === 0 || raw === "0" || raw === false) return false;
  return null;
}

/** Wraps the stored toggle as one record; a missing or malformed value is no records. */
export function decodeRecorderCaptions(raw: unknown): unknown[] {
  const on = readStoredFlag(raw);
  if (on === null) return [];
  const record: RecorderCaptionsRecord = { id: RECORDER_CAPTIONS_RECORD_ID, on };
  return [record];
}

/**
 * Rebuilds the stored value from records (the inverse of
 * {@link decodeRecorderCaptions}): `1` for on and `0` for off, which
 * `JSON.stringify` writes as the `"1"` / `"0"` the recorder reads. No valid
 * record encodes to `null`, which the recorder reads as off.
 */
export function encodeRecorderCaptions(records: readonly unknown[]): unknown {
  for (const record of records) {
    if (typeof record !== "object" || record === null || Array.isArray(record)) continue;
    const { id, on } = record as { id?: unknown; on?: unknown };
    if (id === RECORDER_CAPTIONS_RECORD_ID && typeof on === "boolean") return on ? 1 : 0;
  }
  return null;
}
