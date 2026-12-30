"use client"

/**
 * @fileoverview Drives the shared tool-record sync for the whole app: turns
 * account mirroring on for a signed-in user and reconciles every collection
 * in `debate-search-evidence`'s `TOOL_RECORD_COLLECTIONS` between this browser and
 * the account.
 *
 * Closes the "per-browser localStorage, not account-synced" Known gap that ran
 * through the whole sidebar — the Practice and Coaching tools, the research and
 * team stores, and the video library's favourites and hidden list. Every one of
 * those tools still reads and writes its own `localStorage` store directly and
 * stays fully usable signed out; the account is a mirror of it, not a
 * replacement for it, matching every other synced store in this repo.
 *
 * Mounted once by `ToolRecordSyncProvider` rather than called from each panel:
 * the stores are shared between tools (a judge round record rebuilds a judge
 * profile; a speech summary becomes a prep note), so syncing them per-panel
 * would mean the same collection reconciling differently depending on which
 * page you happened to open first.
 *
 * Three things hang off the session here, in this order:
 *
 * 1. Mirroring and the guest sign-in prompt follow `isAuthenticated` directly.
 * 2. Every collection reconciles once per tab, and each is baselined for the
 *    watcher as it finishes.
 * 3. Only then does the watcher start, so it cannot race the merge's writes.
 *
 * Alongside, it reports each collection's pull to `tool-record-pull-state`, so
 * a panel opened from a deep link can wait for its collection before saying
 * the linked record isn't here: pending while the session loads and the merge
 * runs, then "checked" or "unchecked" per collection; signed out resets it.
 *
 * @module lib/hooks/useToolRecordSync
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { TOOL_RECORD_COLLECTIONS } from "@debate-ai/research-evidence/src/account-sync/toolRecordCollections"
import {
  beginToolRecordPrefetch,
  endToolRecordPrefetch,
  hydrateToolRecords,
  setToolRecordSyncEnabled,
  type ToolRecordHydrationResult,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-mirror"
import {
  listToolRecordChangesOnClose,
  markToolRecordsSynced,
  notePendingToolRecordChanges,
  rememberMergedToolRecords,
  rememberOpenedToolRecords,
  resetToolRecordAutoSync,
  startToolRecordAutoSync,
  stopToolRecordAutoSync,
  toolRecordsBeforeMerge,
  type ToolRecordFlushResult,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-auto-sync"
import { setPendingToolRecordAccount } from "@debate-ai/research-evidence/src/account-sync/pending-tool-record-changes"
import { setSignedIn } from "@debate-ai/research-evidence/src/account-sync/sign-in-prompt"
import {
  beginToolRecordPull,
  finishToolRecordPull,
  markToolRecordCollectionPulled,
  resetToolRecordPull,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-pull-state"
import { useSession } from "./useSession"
import { publishToolSyncSnapshot, resetToolSyncSnapshot } from "../tools/tool-sync-store"
import { TOOL_SYNC_HYDRATED_KEY } from "../tools/tool-sync-last-merge"

/**
 * Marks a tab as having already reconciled, so the shell document and each
 * dock frame inside it don't each re-run every merge. `sessionStorage`
 * rather than a module-level flag precisely because those are separate
 * documents with separate module state but one shared per-tab store.
 */
const HYDRATED_KEY = TOOL_SYNC_HYDRATED_KEY

/** How long a tab's reconcile counts as current, in ms. */
const HYDRATION_TTL_MS = 10 * 60 * 1000

function hydratedRecently(now: number): boolean {
  if (typeof sessionStorage === "undefined") return false
  try {
    const raw = sessionStorage.getItem(HYDRATED_KEY)
    if (!raw) return false
    const at = Number(raw)
    return Number.isFinite(at) && now - at < HYDRATION_TTL_MS
  } catch {
    return false
  }
}

/** Whether a collection's reconcile failed because the server did (a 5xx or no answer). */
function serverFailed(result: ToolRecordHydrationResult): boolean {
  return !result.synced && Boolean(result.error)
}

function markHydrated(now: number): void {
  if (typeof sessionStorage === "undefined") return
  try {
    sessionStorage.setItem(HYDRATED_KEY, String(now))
  } catch {
    // A browser refusing session storage just reconciles once per document
    // instead of once per tab — wasteful, never wrong (the merge is a union).
  }
}

function clearHydrated(): void {
  if (typeof sessionStorage === "undefined") return
  try {
    sessionStorage.removeItem(HYDRATED_KEY)
  } catch {
    // Nothing to do — the next sign-in re-reconciles at worst one merge late.
  }
}

export interface ToolRecordSyncState {
  /** Whether local writes are mirroring to an account right now. */
  enabled: boolean
  /** Whether the account merge has finished (or been skipped) this tab. */
  reconciled: boolean
  /**
   * One entry per collection the most recent merge or background flush had
   * something to report for. A collection the watcher later reports an error
   * or a push for overwrites its reconcile-time entry, so this always
   * reflects the latest known state, not just the tab's initial reconcile.
   */
  results: ToolRecordHydrationResult[]
  /** Re-runs the merge for every collection, ignoring this tab's TTL. */
  resync: () => void
}

/**
 * Enables account mirroring while signed in and reconciles every synced
 * collection once per tab.
 *
 * @returns What the sync is doing, for the `/settings` status list.
 */
export function useToolRecordSync(): ToolRecordSyncState {
  const { isAuthenticated, isLoading, user } = useSession()
  // Read inside the reconcile rather than added to its dependencies: the
  // session object can be re-created without the account changing, and a
  // sign-in/sign-out already re-runs the reconcile through `isAuthenticated`.
  const accountIdRef = useRef<string | null>(null)
  accountIdRef.current = typeof user?.id === "string" && user.id ? user.id : null
  const [reconciled, setReconciled] = useState(false)
  const reconciledRef = useRef(false)
  reconciledRef.current = reconciled
  const [results, setResults] = useState<ToolRecordHydrationResult[]>([])
  const [resyncNonce, setResyncNonce] = useState(0)
  const runningRef = useRef(false)

  // Before the merge and the watcher below: both read the changes this account
  // hasn't confirmed yet, which are kept per account.
  const accountId = accountIdRef.current
  useEffect(() => {
    setPendingToolRecordAccount(isAuthenticated ? accountId : null)
    return () => {
      // The session ended: list what was changed since the watcher's last tick
      // while the account is still known. Not during a merge, whose own writes
      // would be taken for edits.
      if (reconciledRef.current) notePendingToolRecordChanges()
      setPendingToolRecordAccount(null)
    }
  }, [isAuthenticated, accountId])

  // Mirroring follows the session directly: a sign-out stops it immediately
  // rather than waiting for the next failed request to notice.
  useEffect(() => {
    setToolRecordSyncEnabled(isAuthenticated)
    // The guest prompt reads the same flag the mirror does, so the two can
    // never disagree about whether there is an account to save to.
    setSignedIn(isAuthenticated)
    if (!isAuthenticated) {
      clearHydrated()
      setReconciled(false)
      setResults([])
      stopToolRecordAutoSync()
      // Snapshots describe the *previous* account's stores. Kept around, the
      // next sign-in would treat everything already local as already synced
      // and push none of it.
      resetToolRecordAutoSync()
    }
    return () => {
      setToolRecordSyncEnabled(false)
      setSignedIn(false)
      stopToolRecordAutoSync()
    }
  }, [isAuthenticated])

  useEffect(() => {
    // A session still loading may yet be signed in, so deep-linked panels wait
    // rather than call their record missing a moment before the merge starts.
    if (isLoading) {
      beginToolRecordPull()
      // The tools are usable already, so an edit can land before the merge does.
      rememberOpenedToolRecords()
      return
    }
    if (!isAuthenticated) {
      resetToolRecordPull()
      // Signed out: what is edited from here isn't a change to an account's copy.
      resetToolRecordAutoSync()
      return
    }

    const now = Date.now()
    const forced = resyncNonce > 0
    if (!forced && hydratedRecently(now)) {
      // Another document in this tab (the shell or a dock frame) reconciled
      // within the TTL, so what is in local storage already includes the account.
      finishToolRecordPull(true)
      setReconciled(true)
      return
    }
    if (runningRef.current) return
    runningRef.current = true
    beginToolRecordPull()
    rememberOpenedToolRecords()

    let cancelled = false
    void (async () => {
      const merged: ToolRecordHydrationResult[] = []
      // One GET for the whole catalog, which every merge below then reads its
      // own slice out of.
      beginToolRecordPrefetch()
      // Sequential, not `Promise.all`: the whole catalog in flight at once is
      // dozens of D1 reads racing the page's own first paint, for data no panel
      // needs before it is mounted. The catalog is fetched in one request up
      // front (see `hydrateToolRecords`' shared prefetch), so this loop is
      // merging cached responses rather than making a request per collection.
      for (const collection of TOOL_RECORD_COLLECTIONS) {
        if (cancelled) return
        const result = await hydrateToolRecords(collection.key, {
          accountId: accountIdRef.current,
          before: toolRecordsBeforeMerge(collection.key),
          onMerged: (records) => rememberMergedToolRecords(collection.key, records),
        })
        merged.push(result)
        markToolRecordCollectionPulled(collection.key, result.synced)
        // Baseline the watcher per collection, as soon as that collection is
        // reconciled: everything in the store at this moment either came from
        // the account or was just pushed to it, so the first flush sends only
        // what changes from here. Doing it after the whole loop would let a
        // save made mid-reconcile be baselined as already-synced and never go
        // up at all.
        markToolRecordsSynced(collection.key, result.unsent)
      }
      endToolRecordPrefetch()
      if (cancelled) return
      // A reconcile that hit server errors (D1 overloaded, the session lookup
      // failing) is not current: leaving it unmarked lets the next page load
      // try again instead of skipping the account for the next ten minutes.
      if (!merged.some(serverFailed)) markHydrated(Date.now())
      finishToolRecordPull(false)
      setResults(merged)
      setReconciled(true)
      runningRef.current = false
    })().catch(() => {
      endToolRecordPrefetch()
      // `hydrateToolRecords` already swallows per-collection failures; this
      // only catches something unexpected, and a browser that can't reach the
      // account still has every tool working against its local store.
      runningRef.current = false
      if (!cancelled) {
        finishToolRecordPull(false)
        setReconciled(true)
      }
    })

    return () => {
      cancelled = true
      runningRef.current = false
      // A reconcile abandoned part-way must not leave its payload behind for
      // the next one to serve as if it were fresh.
      endToolRecordPrefetch()
    }
  }, [isAuthenticated, isLoading, resyncNonce])

  // Until the watcher below takes over, a page that is hidden or closed still
  // has to list its edits, or the next load replaces them with older copies.
  const merging = isLoading || (isAuthenticated && !reconciled)
  useEffect(() => (merging ? listToolRecordChangesOnClose() : undefined), [merging])

  // Watch for local changes only once the merge has baselined every store.
  // Started here rather than alongside `setToolRecordSyncEnabled` because a
  // watcher running during hydration would race the merge's own writes and
  // push back records it had just adopted.
  //
  // The watcher's own ticks run on a timer this hook never awaits, so its
  // results have to be folded into `results` here rather than read off a
  // return value — otherwise a record that grows past the sync's size cap
  // *after* the tab's initial reconcile (the only other producer of
  // `results`) would never be reflected in `/settings`' "Synced" row, which
  // would then go on claiming a tool is synced when its latest edit only
  // ever reached local storage.
  useEffect(() => {
    if (!isAuthenticated || !reconciled) return
    return startToolRecordAutoSync((flushed: ToolRecordFlushResult[]) => {
      setResults((current) => {
        const byCollection = new Map(current.map((result) => [result.collection, result]))
        for (const result of flushed) {
          byCollection.set(result.collection, {
            collection: result.collection,
            adopted: 0,
            pushed: result.pushed,
            synced: !result.error,
            ...(result.error ? { error: result.error } : {}),
          })
        }
        return [...byCollection.values()]
      })
    })
  }, [isAuthenticated, reconciled])

  const resync = useCallback(() => {
    // The merge about to run takes the account's copy of a record unless it is
    // known to have changed here, so list what the watcher hasn't sent yet.
    notePendingToolRecordChanges()
    clearHydrated()
    setReconciled(false)
    setResyncNonce((nonce) => nonce + 1)
  }, [])

  // Pull in what other devices saved: a tab left open past the TTL re-runs the
  // merge when it comes back to the foreground, rather than waiting for a
  // reload. Hiding flushes the watcher first, so local edits are already on
  // the account by the time the merge adopts its copies.
  useEffect(() => {
    if (!isAuthenticated || !reconciled || typeof document === "undefined") return
    const onVisible = () => {
      if (document.visibilityState !== "visible") return
      if (hydratedRecently(Date.now())) return
      resync()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [isAuthenticated, reconciled, resync])

  // Mirror the state into the shared store so each tool page's badge can read
  // it without calling this hook (whose cleanups stop the global watcher).
  useEffect(() => {
    publishToolSyncSnapshot({ enabled: isAuthenticated, reconciled, results, resync })
  }, [isAuthenticated, reconciled, results, resync])
  useEffect(() => resetToolSyncSnapshot, [])
  useEffect(() => resetToolRecordPull, [])

  return { enabled: isAuthenticated, reconciled, results, resync }
}
