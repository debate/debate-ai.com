/**
 * @fileoverview Which of a synced store's records are in the user's account,
 * by record id, for a list that shows it on each row.
 *
 * `getToolRecordSyncStatus` answers the same question for one record, but its
 * `"synced"` only means "matches the watcher's baseline". The watcher also
 * baselines two things the account doesn't have: every record of a collection
 * whose account merge failed, and records over the account's size limit. This
 * module tells those apart, so a row never claims a copy that isn't there.
 *
 * @module account-sync/account-copy-status
 */

import { getToolRecordSyncStatus } from "./tool-record-auto-sync";
import { snapshotLocalToolRecords } from "./tool-record-mirror";
import { getToolRecordPullStatus } from "./tool-record-pull-state";
import { MAX_TOOL_RECORD_BYTES, findToolRecordCollection } from "./toolRecordCollections";

/**
 * - `"saved"`: the account has this version.
 * - `"unsent"`: this version hasn't reached the account yet.
 * - `"too-large"`: over the account's size limit, so it stays on this device.
 */
export type AccountCopyStatus = "saved" | "unsent" | "too-large";

/**
 * Where each record in one store stands. A record whose state isn't known is
 * left out: signed out, before the account merge, or after a merge that failed.
 *
 * @param collectionKey - A key from `TOOL_RECORD_COLLECTIONS`.
 */
export function getAccountCopyStatuses(collectionKey: string): ReadonlyMap<string, AccountCopyStatus> {
  const statuses = new Map<string, AccountCopyStatus>();
  const collection = findToolRecordCollection(collectionKey);
  if (!collection) return statuses;
  const accountRead = getToolRecordPullStatus(collectionKey) === "checked";
  for (const [id, json] of snapshotLocalToolRecords(collection)) {
    const status = getToolRecordSyncStatus(collectionKey, JSON.parse(json));
    if (status === "unknown") continue;
    if (json.length > MAX_TOOL_RECORD_BYTES) statuses.set(id, "too-large");
    else if (status === "pending") statuses.set(id, "unsent");
    else if (accountRead) statuses.set(id, "saved");
  }
  return statuses;
}
