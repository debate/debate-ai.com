/**
 * @fileoverview The R2 side of deleting an account. `deleteUserAccount` clears
 * D1, but recordings live in the `ROUND_RECORDINGS` bucket, where no foreign
 * key reaches them: once the rows are gone nothing in the app can list or
 * remove the files.
 *
 * Live-stream segments (`live-rounds/`) are left alone: a stream is a shared
 * replay of several debaters, not one account's file.
 *
 * @module lib/admin/delete-user-files
 */
import {
  ROUND_RECORDINGS_PREFIX,
  type RoundRecordingsBucket,
  getRoundRecordingsBucket,
} from "@/lib/round-recordings/storage";
import { redoAudioKey } from "@/lib/rebuttal-redos/audio-key";

/** R2 deletes at most this many keys per call. */
const DELETE_BATCH = 1000;

/** Every key under `prefix`, following R2's pagination. */
async function listKeys(bucket: RoundRecordingsBucket, prefix: string): Promise<string[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, cursor });
    keys.push(...page.objects.map((object) => object.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return keys;
}

/**
 * Deletes the user's saved round recordings and the takes of the given
 * rebuttal redos. Throws when R2 does, so the caller can keep the account and
 * try again; repeating it is safe. Does nothing when the bucket isn't bound,
 * as in local development.
 *
 * @param redoIds Redos whose rows go with the account. A redo with no take is
 *   fine: R2 ignores a missing key.
 */
export async function deleteUserFiles(userId: string, redoIds: string[]): Promise<void> {
  const bucket = getRoundRecordingsBucket();
  if (!bucket) return;
  // The trailing slash keeps "user1" from matching "user10".
  const keys = [...(await listKeys(bucket, `${ROUND_RECORDINGS_PREFIX}${userId}/`)), ...redoIds.map(redoAudioKey)];
  for (let at = 0; at < keys.length; at += DELETE_BATCH) {
    await bucket.delete(keys.slice(at, at + DELETE_BATCH));
  }
}
