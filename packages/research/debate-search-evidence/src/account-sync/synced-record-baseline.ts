/**
 * @fileoverview Lets a local-first collection of editable records tell a
 * record deleted on another device from one that never reached the account.
 *
 * Built on the per-account baseline in `synced-id-baseline.ts`, but remembers
 * which *version* of each record the account held, not just its id. A local
 * record is taken for deleted elsewhere only when the exact copy here was in
 * the account and the account no longer has the record. An edit gives the
 * record a new version, so one that failed to save is pushed, not dropped.
 *
 * @module account-sync/synced-record-baseline
 */

import {
  lastSyncedAccountId,
  readSyncedIdBaseline,
  SYNCED_ID_BASELINE_KEY,
  writeSyncedIdBaseline,
} from "./synced-id-baseline";

/** One saved copy of a record: its id, and the `updatedAt` stamped by that save (absent on very old records). */
export interface RecordVersion {
  id: string;
  updatedAt?: number;
}

/** An account's records, and whose account it is. */
export interface AccountRecords<T> {
  records: T[];
  /** The account that answered, or `null` when the response didn't say (it leaves the id out of an incomplete list). */
  accountId: string | null;
}

/** Reads a successful list response whose `X-Account-Id` header names the account. */
export async function readAccountRecords<T>(res: Response): Promise<AccountRecords<T>> {
  return { records: (await res.json()) as T[], accountId: res.headers.get("X-Account-Id") };
}

/** One merge with the account, started before the account is asked. */
export interface SyncedRecordMerge {
  /**
   * Compares this browser's records with the account's answer, and remembers
   * the account's for the next merge.
   *
   * @param accountId Whose list it is, or `null` when the answer didn't say:
   *   then nothing counts as deleted and nothing is remembered.
   * @returns The ids deleted on another device, to drop here rather than push.
   */
  settle(accountId: string | null, local: readonly RecordVersion[], account: readonly RecordVersion[]): Set<string>;
}

export interface SyncedRecordBaseline {
  /** Call before requesting the account's list. */
  startMerge(): SyncedRecordMerge;
  /** Call before saving `record` to the account; call the returned function once that save has gone through. */
  trackSave(record: RecordVersion): () => void;
  /**
   * Call when records are deleted here. Without it, one added back with the
   * same id and `updatedAt` (from a backup file) whose save then failed would
   * look deleted on another device, and be dropped.
   */
  forget(ids: readonly string[]): void;
}

/** What the baseline stores for one copy, or `null` for a copy with no version, which is never taken for deleted. */
function tokenOf({ id, updatedAt }: RecordVersion): string | null {
  return updatedAt === undefined ? null : `${updatedAt}:${id}`;
}

/** The record id in a stored token. */
function idOf(token: string): string {
  return token.slice(token.indexOf(":") + 1);
}

function tokensOf(records: readonly RecordVersion[]): string[] {
  return records.map(tokenOf).filter((token) => token !== null);
}

/** Creates the baseline kept under `collectionKey` in the shared store. */
export function createSyncedRecordBaseline(collectionKey: string): SyncedRecordBaseline {
  let mergedAccountId: string | null = null;

  return {
    startMerge: () => {
      // Taken now, not when the answer arrives: a record another tab saves in
      // between joins the baseline but isn't in the answer, and would look deleted.
      let before: string | null = null;
      try {
        before = localStorage.getItem(SYNCED_ID_BASELINE_KEY);
      } catch {
        // Storage is out of reach: no baseline, so nothing is taken for a delete.
      }
      return {
        settle: (accountId, local, account) => {
          mergedAccountId = accountId;
          if (!accountId) return new Set();
          const held = readSyncedIdBaseline(accountId, collectionKey, { getItem: () => before });
          writeSyncedIdBaseline(accountId, collectionKey, tokensOf(account));
          const inAccount = new Set(account.map(({ id }) => id));
          const deleted = local.filter((record) => {
            const token = tokenOf(record);
            return token !== null && held?.has(token) && !inAccount.has(record.id);
          });
          return new Set(deleted.map(({ id }) => id));
        },
      };
    },
    trackSave: (record) => {
      // The account being saved to now; a later merge may find another one signed in.
      const accountId = mergedAccountId;
      const token = tokenOf(record);
      return () => {
        if (!accountId || token === null) return;
        // Null when another tab has since merged a different account: leave that one alone.
        const held = readSyncedIdBaseline(accountId, collectionKey);
        if (!held) return;
        // The account keeps one copy per id, so this one replaces any older version.
        const others = [...held].filter((entry) => idOf(entry) !== record.id);
        writeSyncedIdBaseline(accountId, collectionKey, [...others, token]);
      };
    },
    forget: (ids) => {
      const accountId = lastSyncedAccountId();
      const held = accountId && readSyncedIdBaseline(accountId, collectionKey);
      if (!accountId || !held) return;
      const gone = new Set(ids);
      const kept = [...held].filter((entry) => !gone.has(idOf(entry)));
      if (kept.length < held.size) writeSyncedIdBaseline(accountId, collectionKey, kept);
    },
  };
}
