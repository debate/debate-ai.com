/**
 * @fileoverview Adapts the speech recorder's captions toggle (`@debate-ai/timer`'s
 * `recorder/captions-preference.ts`, key `debate-recording-captions`) — one
 * flag, not an array — to the array-of-records shape `TOOL_RECORD_COLLECTIONS`
 * syncs, as a single record with a fixed id.
 *
 * The recorder stores `{"on":true,"chosenAt":<Unix ms>}`. Values it wrote
 * before `chosenAt` existed are `"1"` (on) or `"0"` (off), which `JSON.parse`
 * reads as the numbers `1` and `0`, so no upgrade step is needed: either form
 * is read as-is, and a record with no time is written back as `1` / `0`.
 * Anything else — a corrupt value, or the `null` an empty merge writes — is
 * no records, so it is never pushed to the account and the recorder reads it
 * as "off" (its default).
 *
 * `chosenAt` decides a conflict ({@link preferRecorderCaptions}): the choice
 * made most recently wins, rather than the account's copy always replacing
 * this browser's.
 *
 * Pure — no storage or network.
 *
 * @module account-sync/recorder-captions-codec
 */

/** The one record's id; there is a single captions toggle per account. */
export const RECORDER_CAPTIONS_RECORD_ID = "captions";

/** The one record this collection syncs. `chosenAt` is absent on a choice stored before it existed. */
export interface RecorderCaptionsRecord {
  id: typeof RECORDER_CAPTIONS_RECORD_ID;
  on: boolean;
  chosenAt?: number;
}

/** Whether `value` is a usable "chosen at" time: a positive whole number of Unix milliseconds. */
export function isRecorderCaptionsChosenAt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

/** A bare stored flag (`1` / `0`, `"1"` / `"0"`, `true` / `false`), or `null`. */
function readFlag(raw: unknown): boolean | null {
  if (raw === 1 || raw === "1" || raw === true) return true;
  if (raw === 0 || raw === "0" || raw === false) return false;
  return null;
}

/**
 * Reads `{ on, chosenAt }` from a bare flag or an object with a boolean `on`,
 * dropping a malformed time. `null` when it is neither "on" nor "off".
 */
function readChoice(value: unknown): { on: boolean; chosenAt?: number } | null {
  const flag = readFlag(value);
  if (flag !== null) return { on: flag };
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { on, chosenAt } = value as { on?: unknown; chosenAt?: unknown };
  if (typeof on !== "boolean") return null;
  return isRecorderCaptionsChosenAt(chosenAt) ? { on, chosenAt } : { on };
}

/**
 * Wraps the stored toggle as one record. The recorder stores `{ on, chosenAt }`;
 * a bare `1` / `0` (written before `chosenAt` existed) becomes a record with no
 * time. A missing or malformed value is no records.
 */
export function decodeRecorderCaptions(raw: unknown): unknown[] {
  const choice = readChoice(raw);
  if (!choice) return [];
  const record: RecorderCaptionsRecord = { id: RECORDER_CAPTIONS_RECORD_ID, ...choice };
  return [record];
}

/**
 * Rebuilds the stored value from records (the inverse of
 * {@link decodeRecorderCaptions}): `{ on, chosenAt }` for a record that carries
 * a time, `1` / `0` for one that doesn't. No valid record encodes to `null`,
 * which the recorder reads as off.
 */
export function encodeRecorderCaptions(records: readonly unknown[]): unknown {
  for (const record of records) {
    if (typeof record !== "object" || record === null || Array.isArray(record)) continue;
    if ((record as { id?: unknown }).id !== RECORDER_CAPTIONS_RECORD_ID) continue;
    // Only an object with a boolean `on` counts here; a bare flag is not a record.
    if (typeof (record as { on?: unknown }).on !== "boolean") continue;
    const choice = readChoice(record);
    if (!choice) continue;
    if (choice.chosenAt === undefined) return choice.on ? 1 : 0;
    return choice;
  }
  return null;
}

/**
 * Which copy of the toggle wins a merge: this browser's only when it was
 * chosen later than the account's, or the account's copy carries no time (it
 * was stored before `chosenAt` existed, so this browser's timed choice is
 * newer). A tie, or a local copy with no time, keeps the account's — the
 * account stays the shared truth whenever the times can't tell the two apart.
 *
 * Times come from each device's clock, so a device whose clock runs far ahead
 * can win a choice made later elsewhere; that is recorded as a Known gap.
 */
export function preferRecorderCaptions(local: unknown, remote: unknown): "local" | "remote" {
  const localAt = readChoice(local)?.chosenAt;
  if (localAt === undefined) return "remote";
  const remoteChoice = readChoice(remote);
  if (!remoteChoice) return "local";
  if (remoteChoice.chosenAt === undefined) return "local";
  return localAt > remoteChoice.chosenAt ? "local" : "remote";
}
