"use client"

/**
 * @fileoverview Account sync for `/speech-documents`'s send-log history —
 * closes the standing "docs" gap next to `useFavoriteTools`/
 * `useJudgeDecisions`/`useWordCountRounds`: flows, rounds, word-count
 * rounds, and judge decisions were all already account-synced, but the
 * Speech Documents send log (`speechSendLogStore`, IndexedDB via
 * `debate-editor`) stayed per-browser. Local-first, mirroring
 * `useJudgeDecisions`'s convention: the panel keeps reading/writing the
 * local store (which already works fully signed out), and this hook layers
 * a one-time account merge plus ongoing best-effort push/delete sync on
 * top.
 *
 * Unlike `useJudgeDecisions` (synchronous localStorage), `speechSendLogStore`
 * is async (IndexedDB, cross-tab BroadcastChannel) — the merge awaits
 * `store.init()`/`store.add()`, and new entries (however they arrive: this
 * hook's own mount, another tab, or the editor's own `sendToSpeech` call)
 * are caught via `store.subscribe` and diffed against a module-level
 * `knownSyncedIds` set rather than only at explicit call sites, since the
 * store has callers this hook doesn't control (`speech-doc-send.ts`).
 *
 * Remote entries adopted during the merge go through `store.mergeRemote`,
 * which re-sorts the combined log by `sentAt` in one batch rather than
 * appending each one at the end of local insertion order — so an entry
 * sent earlier from another device (adopted out of order relative to this
 * browser's own local history) still lands in its correct chronological
 * position instead of showing as the newest.
 *
 * A removed entry's id waits in `accountDeletes` (persisted in `localStorage`)
 * until the account confirms its `DELETE`. The merge never adopts a pending id
 * and sends its delete again, so a removal made while the merge is in flight,
 * or one whose request failed, isn't undone by this or a later page load. Each
 * waits for the account it was made on, not whoever signs in next. A browser
 * known to be signed out records nothing: it has no account copy.
 *
 * An entry removed on another device is dropped here rather than pushed back
 * up: the ids the account held at this browser's last merge are remembered per
 * account (`account-sync/synced-id-baseline.ts`), and a local entry that was in
 * the account then and is gone now was removed elsewhere. Entries never change
 * once sent, so dropping one can't lose an edit.
 *
 * A removal the account hasn't taken is also reported (`deleteFailures`),
 * whether its `DELETE` failed or the account couldn't be loaded at all.
 * Retrying the second kind loads and merges the account again.
 *
 * @module lib/hooks/useSpeechSendLogSync
 */

import { useCallback, useEffect, useState } from "react"
import { speechSendLogStore, type SpeechSendLogEntry } from "@debate-ai/editor/engine"
import {
  createAccountDeleteQueue,
  type AccountDeleteFailures,
} from "@debate-ai/research-evidence/src/account-sync/account-delete-queue"
import {
  lastSyncedAccountId,
  readSyncedIdBaseline,
  SYNCED_ID_BASELINE_KEY,
  writeSyncedIdBaseline,
} from "@debate-ai/research-evidence/src/account-sync/synced-id-baseline"
import {
  deleteSavedSpeechSendLogEntryFromAccount,
  listSavedSpeechSendLog,
  saveSpeechSendLogEntryToAccount,
} from "../speech-send-log-client"

/** `localStorage` key for the removed entries the account hasn't confirmed removing yet. */
export const PENDING_SPEECH_SEND_LOG_DELETES_KEY = "speechSendLog:pendingAccountDeletes"

// Module-level (not per-hook-instance) so multiple mounts share one account
// fetch, one "is this browser signed in" flag, and one record of which
// entry ids are already known to be synced — mirrors useJudgeDecisions.
let remoteAvailable = false
let remoteMergePromise: Promise<void> | null = null
/** True once `remoteMergePromise` has resolved, so a later mount starts out settled. */
let remoteMergeSettled = false
/** The account this page load merged with, or null when the answer didn't name one. */
let mergedAccountId: string | null = null
const knownSyncedIds = new Set<string>()
const accountDeletes = createAccountDeleteQueue(
  PENDING_SPEECH_SEND_LOG_DELETES_KEY,
  (id) => deleteSavedSpeechSendLogEntryFromAccount(id),
  lastSyncedAccountId,
)
// Retrying removals after a failed account load loads it again.
accountDeletes.onReload(() => {
  remoteMergePromise = null
})

/** This log's entry in the shared per-account baseline of ids the account holds. */
const BASELINE_COLLECTION = "speechSendLog"

/** The stored baseline as it is right now, or null when there is none or storage is out of reach. */
function snapshotBaseline(): string | null {
  try {
    return localStorage.getItem(SYNCED_ID_BASELINE_KEY)
  } catch {
    return null
  }
}

/** Remembers that `accountId` now holds entry `id`. */
function rememberSynced(accountId: string | null, id: string): void {
  if (!accountId) return
  // Null when another tab has since merged a different account: leave that one alone.
  const held = readSyncedIdBaseline(accountId, BASELINE_COLLECTION)
  if (held) writeSyncedIdBaseline(accountId, BASELINE_COLLECTION, held.add(id))
}

/** Best-effort pushes `entry` unless it is already synced (or on its way), or waiting to be deleted. */
function pushEntry(entry: SpeechSendLogEntry): void {
  if (knownSyncedIds.has(entry.id) || accountDeletes.has(entry.id)) return
  knownSyncedIds.add(entry.id)
  const accountId = mergedAccountId
  saveSpeechSendLogEntryToAccount(entry).then(
    () => rememberSynced(accountId, entry.id),
    () => {
      // Give up the claim, so the next store change or page load that still
      // includes this entry tries again.
      knownSyncedIds.delete(entry.id)
    },
  )
}

/** Drops local entries that were already removed. Marked as known first, so a store change on the way can't push them. */
async function dropRemoved(removed: readonly SpeechSendLogEntry[], localCount: number): Promise<void> {
  if (removed.length === 0) return
  for (const entry of removed) knownSyncedIds.add(entry.id)
  // The whole history: one write rather than one per entry.
  if (removed.length === localCount) await speechSendLogStore.clear()
  else for (const entry of removed) await speechSendLogStore.remove(entry.id)
}

function ensureRemoteMerged(): Promise<void> {
  if (!remoteMergePromise) {
    // Read before asking: an entry another tab syncs while the account is
    // answering is in the later baseline but not in the answer, and would look
    // removed elsewhere.
    const baselineBefore = snapshotBaseline()
    remoteMergePromise = listSavedSpeechSendLog()
      .then(async (answer) => {
        if (answer === null) {
          accountDeletes.markSignedOut()
          return
        }
        const { entries: remoteEntries, accountId } = answer

        // Before `remoteAvailable`: a removal made during this wait is only
        // recorded, and the pending list read below then covers it.
        await speechSendLogStore.init()
        remoteAvailable = true
        mergedAccountId = accountId

        // One removed here is never adopted back; it is deleted from the account instead.
        const keptEntries = accountDeletes.applyToMerge(remoteEntries, (entry) => entry.id, { accountId })
        const keptIds = new Set(keptEntries.map((entry) => entry.id))
        for (const id of keptIds) knownSyncedIds.add(id)

        const localEntries = speechSendLogStore.list()
        const localIds = new Set(localEntries.map((e) => e.id))

        // Removed here, but the store's write didn't persist. Read before any
        // await: once its delete goes through nothing marks the entry as
        // removed, and it would be pushed back up.
        const removed = localEntries.filter((entry) => accountDeletes.has(entry.id) && !keptIds.has(entry.id))

        if (accountId) {
          const remoteIds = new Set(remoteEntries.map((entry) => entry.id))
          const heldBefore = readSyncedIdBaseline(accountId, BASELINE_COLLECTION, { getItem: () => baselineBefore })
          const removedElsewhere = localEntries.filter(
            (entry) => heldBefore?.has(entry.id) && !remoteIds.has(entry.id) && !removed.includes(entry),
          )
          removed.push(...removedElsewhere)
          // The dropped ids stay in until the next merge: the store doesn't wait
          // for its write, and an entry whose drop didn't persist must be
          // dropped again, not pushed.
          writeSyncedIdBaseline(accountId, BASELINE_COLLECTION, [...remoteIds, ...removed.map((entry) => entry.id)])
        }
        await dropRemoved(removed, localEntries.length)

        const missingLocally = keptEntries.filter((entry) => !localIds.has(entry.id))
        if (missingLocally.length > 0) {
          await speechSendLogStore.mergeRemote(missingLocally)
        }
        // The log as it is now: one removed during the waits above must not be pushed.
        for (const entry of speechSendLogStore.list()) pushEntry(entry)
      })
      .catch(() => {
        // The load failed (network/server error): local-only history until a
        // retried removal or the next page load asks again.
        accountDeletes.markLoadFailed()
      })
      .finally(() => {
        remoteMergeSettled = true
      })
  }
  return remoteMergePromise
}

export type UseSpeechSendLogSyncResult = {
  /** Whether this browser is signed in and syncing speech-document history to the account. */
  synced: boolean
  /**
   * Whether the one-time account merge has finished (signed out or failed
   * counts as finished). Until then an `?entry=` id that isn't on this device
   * may still be on its way from the account.
   */
  settled: boolean
  /** Removes one entry both locally and (best-effort) from the account. */
  removeEntry: (id: string) => void
  /** Clears every entry both locally and (best-effort) from the account. */
  clearAll: () => void
  /** Removals the account hasn't taken, for `AccountDeleteFailuresNotice`. */
  deleteFailures: AccountDeleteFailures
}

/**
 * Binds account sync on top of `speechSendLogStore`'s existing local-first
 * state. Does not itself expose the entry list — `SpeechSendLogPanel`
 * already reads that straight from the store via its own subscription; this
 * hook only adds the sync side effects and the two mutators that also need
 * to touch the account.
 */
export function useSpeechSendLogSync(): UseSpeechSendLogSyncResult {
  const [synced, setSynced] = useState(remoteAvailable)
  const [settled, setSettled] = useState(remoteMergeSettled)

  useEffect(() => {
    let cancelled = false
    const mergeAccount = () => {
      ensureRemoteMerged().then(() => {
        if (cancelled) return
        setSynced(remoteAvailable)
        setSettled(true)
      })
    }
    mergeAccount()
    const stopReloading = accountDeletes.onReload(mergeAccount)

    const unsubscribe = speechSendLogStore.subscribe((entries: SpeechSendLogEntry[]) => {
      if (!remoteAvailable) return
      for (const entry of entries) pushEntry(entry)
    })

    return () => {
      cancelled = true
      stopReloading()
      unsubscribe()
    }
  }, [])

  const removeEntry = useCallback((id: string) => {
    void speechSendLogStore.remove(id)
    knownSyncedIds.delete(id)
    accountDeletes.request([id])
  }, [])

  const clearAll = useCallback(() => {
    const ids = speechSendLogStore.list().map((e) => e.id)
    void speechSendLogStore.clear()
    for (const id of ids) knownSyncedIds.delete(id)
    accountDeletes.request(ids)
  }, [])

  return {
    synced,
    settled,
    removeEntry,
    clearAll,
    deleteFailures: accountDeletes.failures,
  }
}
