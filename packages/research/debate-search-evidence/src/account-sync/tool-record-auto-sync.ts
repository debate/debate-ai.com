/**
 * @fileoverview The generic half of the tool-record sync: a watcher that
 * flushes any catalog collection's `localStorage` changes to the account
 * without that collection's package knowing the sync exists.
 *
 * `account-sync/tool-record-mirror.ts` syncs a store by having its own `save*`/
 * `delete*` functions call `mirrorToolRecord*`. That is precise and immediate,
 * and it is the right thing for a store whose writes all funnel through one
 * pair of functions. It does not scale to the rest of the sidebar: the tools
 * keep something like ninety `localStorage`-backed stores between them, written
 * from panels, hooks, CSV importers, undo stacks and each other, and wiring
 * every one of those call sites by hand is both a very large mechanical change
 * across a dozen packages and a standing invitation for the next call site to
 * forget.
 *
 * So this module syncs by *observation* instead of by instrumentation. It keeps
 * a snapshot of each collection's serialized records and, whenever something
 * might have changed, diffs the store against that snapshot and pushes what
 * moved: upserts for records that are new or whose JSON differs, deletes for
 * ids that are gone. Adding a tool to the sync becomes one entry in
 * `TOOL_RECORD_COLLECTIONS` — no edit to the owning package at all.
 *
 * The two mechanisms compose rather than compete. An instrumented store's
 * `mirrorToolRecordSave` still goes out the moment the user clicks; the
 * watcher then sees that record already matching its snapshot and sends
 * nothing. The watcher is the floor, not the path.
 *
 * What it costs: a change is visible to the account at the next tick rather
 * than instantly, and a record edited to an identical value is not re-sent.
 * Both are fine for stores whose records are create/replace/delete — which, per
 * `mergeToolRecords`, is all of them.
 *
 * It never throws and never blocks a local write, the same contract the mirror
 * keeps: a browser that cannot reach the account goes on working against its
 * local store.
 *
 * @module account-sync/tool-record-auto-sync
 */

import {
  TOOL_RECORD_COLLECTIONS,
  findToolRecordCollection,
  toolRecordId,
  MAX_TOOL_RECORD_BYTES,
  MAX_TOOL_RECORDS_PER_PUSH,
  type ToolRecordCollection,
} from "./toolRecordCollections";
import { isBulkStorageKey, loadBulkStorage } from "./bulk-storage";
import {
  isToolRecordStoreLoaded,
  isToolRecordSyncEnabled,
  oversizedToolRecordsMessage,
  readStoredToolRecords,
  setToolRecordSyncEnabled,
  snapshotLocalToolRecords,
  snapshotStoredToolRecords,
} from "./tool-record-mirror";
import {
  ToolRecordSyncError,
  deleteToolRecordFromAccount,
  saveToolRecordsToAccount,
} from "./tool-records-client";
import {
  readPendingToolRecordChanges,
  updatePendingToolRecordChanges,
} from "./pending-tool-record-changes";

/**
 * How often the watcher re-reads the stores, in ms.
 *
 * Reading ~90 `localStorage` keys and comparing strings is cheap and
 * synchronous, but it is not free, so this is slow enough to be invisible
 * between user actions and fast enough that a tab closed shortly after a save
 * has still flushed it. The event triggers below carry the urgent cases.
 */
export const TOOL_RECORD_AUTO_SYNC_INTERVAL_MS = 15_000;

/** The serialized records last known to match the account, per collection. */
const snapshots = new Map<string, Map<string, string>>();

/**
 * The raw `localStorage` string each collection held when its snapshot was
 * taken — a cheap pre-check so an unchanged store costs one `getItem` and a
 * string compare instead of a parse.
 *
 * This matters at the catalog's size: a tick walks every collection, and
 * almost all of them are unchanged almost every time. Parsing all of them to
 * discover that would put avoidable work on the main thread every 15 seconds.
 * It is only ever an early-out — a miss falls through to the real diff, so a
 * store whose JSON was re-serialized with the same content is caught there
 * and sends nothing anyway.
 */
const rawSnapshots = new Map<string, string>();

/**
 * What each store held when this page opened, for a collection whose snapshot
 * doesn't cover the whole store: one this page hasn't merged, or whose last
 * push failed. A record missing from the snapshot there may simply
 * be unconfirmed, so what the *user* changed is measured against this instead.
 */
const opened = new Map<string, Map<string, string>>();

/**
 * What other documents wrote to each store while this page was still merging:
 * the record's JSON by id, or `null` for one they removed. The shell and its
 * dock frames share the stores, so these are often records another merge just
 * took from the account, and must not be listed as edits made here.
 */
const writtenElsewhere = new Map<string, Map<string, string | null>>();

/** Teardown for everything {@link startToolRecordAutoSync} attached. */
let stop: (() => void) | null = null;

/** Bumped by {@link resetToolRecordAutoSync}, so a flush still in flight then can tell. */
let generation = 0;

/** Guards against a slow flush overlapping the next tick. */
let flushing = false;

/** A collection's stored string as it stands, or `""` when it has none. */
function rawOf(collection: ToolRecordCollection): string {
  return readStoredToolRecords(collection) ?? "";
}

/**
 * Adds what changed in one store since it was last in step with the account to
 * the persisted pending list, so the change survives this page.
 */
function notePendingChanges(collection: ToolRecordCollection): void {
  if (!isToolRecordStoreLoaded(collection)) return;
  const before = opened.get(collection.key) ?? snapshots.get(collection.key);
  if (!before || rawSnapshots.get(collection.key) === rawOf(collection)) return;
  noteDifference(collection, before, snapshotLocalToolRecords(collection));
}

/**
 * Lists what differs between two copies of a store as changed or deleted here,
 * except what {@link writtenElsewhere} says another document did.
 */
function noteDifference(
  collection: ToolRecordCollection,
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): void {
  const elsewhere = writtenElsewhere.get(collection.key);
  updatePendingToolRecordChanges(collection.key, {
    saved: [...after]
      .filter(([id, data]) => before.get(id) !== data && elsewhere?.get(id) !== data)
      .map(([id]) => id),
    deleted: [...before.keys()].filter((id) => !after.has(id) && elsewhere?.get(id) !== null),
  });
}

/** Remembers what another document's write changed in a store (see {@link writtenElsewhere}). */
function noteOtherDocumentsWrite(collection: ToolRecordCollection, event: StorageEvent): void {
  // A bulk store's records aren't in localStorage, so the event says nothing about them.
  if (isBulkStorageKey(collection.storageKey)) return;
  // A cleared browser (`key` is null) carries no old value; what this page knew of is gone.
  const from =
    event.key === null
      ? (toolRecordsBeforeMerge(collection.key) ?? new Map<string, string>())
      : snapshotStoredToolRecords(collection, event.oldValue);
  const to = snapshotStoredToolRecords(collection, event.newValue);
  const changes = writtenElsewhere.get(collection.key) ?? new Map<string, string | null>();
  for (const [id, data] of to) if (from.get(id) !== data) changes.set(id, data);
  for (const id of from.keys()) if (!to.has(id)) changes.set(id, null);
  writtenElsewhere.set(collection.key, changes);
}

/** The collections a `storage` event is about: all of them when the browser was cleared (`key` is null). */
function collectionsWritten(event: StorageEvent): ToolRecordCollection[] {
  return TOOL_RECORD_COLLECTIONS.filter((c) => event.key === null || c.storageKey === event.key);
}

/**
 * Leaves another document's write to a store out of the changes this one lists,
 * while this one can't send anything.
 *
 * That document lists or sends its own changes. If it has signed in again, the
 * write may be records its merge just took from the account; listed as edits
 * made here, they would later win over newer copies from another device. This
 * page's own changes up to that write are listed first.
 */
function skipOtherDocumentsWrite(collection: ToolRecordCollection, event: StorageEvent): void {
  // A bulk store's records aren't in localStorage, so the event says nothing about them.
  if (isBulkStorageKey(collection.storageKey)) return;
  const before = opened.get(collection.key) ?? snapshots.get(collection.key);
  if (!before) return;
  // A cleared browser (`key` is null) carries no old value, and isn't a delete of every record.
  if (event.key !== null) {
    noteDifference(collection, before, snapshotStoredToolRecords(collection, event.oldValue));
  }
  opened.set(collection.key, snapshotStoredToolRecords(collection, event.newValue));
  rawSnapshots.delete(collection.key);
}

/**
 * Records every collection's unsent local changes on the persisted pending
 * list, without sending anything. Synchronous, so it finishes even in a page
 * that is closing, and so a merge about to run sees edits made since the last
 * tick.
 */
export function notePendingToolRecordChanges(): void {
  for (const collection of TOOL_RECORD_COLLECTIONS) notePendingChanges(collection);
}

/**
 * Remembers what every store without a baseline holds right now. Called as the
 * page opens, before the session is known, so an edit made while the first
 * account merge is still loading can be told from an older copy (see
 * {@link toolRecordsBeforeMerge}). A store already remembered keeps its first
 * copy.
 */
export function rememberOpenedToolRecords(): void {
  for (const collection of TOOL_RECORD_COLLECTIONS) {
    if (snapshots.has(collection.key) || opened.has(collection.key)) continue;
    // An unloaded store looks empty, and everything in it would then pass for new.
    if (!isToolRecordStoreLoaded(collection)) continue;
    opened.set(collection.key, snapshotLocalToolRecords(collection));
  }
}

/**
 * The copy of a store that a merge compares it with to find what was edited
 * here since: how the page found it, or how the last merge or flush left it.
 *
 * @param collectionKey - A key from `TOOL_RECORD_COLLECTIONS`.
 * @returns Serialized records by id, or `undefined` when nothing was remembered.
 */
export function toolRecordsBeforeMerge(collectionKey: string): ReadonlyMap<string, string> | undefined {
  return opened.get(collectionKey) ?? snapshots.get(collectionKey);
}

/**
 * Takes what a merge just wrote to a store as the copy to compare it with from
 * here, so that closing the page while the merge is still sending doesn't list
 * the account's own records as edits. Edits made before this point are already
 * on the pending list. Passed to `hydrateToolRecords` as `onMerged`.
 *
 * @param collectionKey - A key from `TOOL_RECORD_COLLECTIONS`.
 * @param records - The store's records as the merge left them, by id.
 */
export function rememberMergedToolRecords(
  collectionKey: string,
  records: ReadonlyMap<string, string>,
): void {
  opened.set(collectionKey, new Map(records));
  rawSnapshots.delete(collectionKey);
  writtenElsewhere.delete(collectionKey);
}

/**
 * Lists this page's edits if it is hidden or closed before the account merge
 * has finished, which is when the watcher takes over. Sends nothing.
 *
 * Without it, an edit made while the account loads is only listed once the
 * account answers, so the next page load would replace it with the account's
 * older copy if the tab closed first. Before the session is known there is no
 * account to list it under; it only tracks other documents' writes then.
 *
 * @returns A function that stops it.
 */
export function listToolRecordChangesOnClose(): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    // Panels dispatch this event by hand after their own writes.
    if (!event.isTrusted) return;
    for (const collection of collectionsWritten(event)) noteOtherDocumentsWrite(collection, event);
  };
  const onHide = () => {
    if (document.visibilityState === "hidden") notePendingToolRecordChanges();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("pagehide", notePendingToolRecordChanges);
  document.addEventListener("visibilitychange", onHide);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("pagehide", notePendingToolRecordChanges);
    document.removeEventListener("visibilitychange", onHide);
  };
}

/**
 * Records a collection's current local store as already matching the account,
 * so the next flush sends only what changes after this point.
 *
 * Called after `hydrateToolRecords` has merged a collection: everything in the
 * store at that moment either came from the account or was just pushed to it,
 * and re-sending all of it on the first tick would turn every sign-in into a
 * full re-upload of every tool.
 *
 * Changes the account still hasn't confirmed are left out, so the next flush
 * sends them and the sync badge doesn't call them saved.
 *
 * @param collectionKey - A key from `TOOL_RECORD_COLLECTIONS`.
 * @param unsent - Ids the merge failed to push (`ToolRecordHydrationResult.unsent`).
 */
export function markToolRecordsSynced(collectionKey: string, unsent: readonly string[] = []): void {
  const collection = findToolRecordCollection(collectionKey);
  if (!collection) return;
  const current = snapshotLocalToolRecords(collection);
  const pending = readPendingToolRecordChanges(collectionKey);
  const unconfirmed = [...unsent, ...pending.saves].filter((id) => current.has(id));
  if (unconfirmed.length === 0 && pending.deletes.size === 0) {
    snapshots.set(collectionKey, current);
    rawSnapshots.set(collectionKey, rawOf(collection));
    opened.delete(collectionKey);
    return;
  }
  opened.set(collectionKey, new Map(current));
  for (const id of unconfirmed) current.delete(id);
  snapshots.set(collectionKey, current);
  rawSnapshots.delete(collectionKey);
}

/**
 * Forgets every snapshot, so the next flush treats each store as entirely
 * unsynced. What a sign-out (and a sign-in as somebody else) leaves behind.
 */
export function resetToolRecordAutoSync(): void {
  snapshots.clear();
  opened.clear();
  writtenElsewhere.clear();
  rawSnapshots.clear();
  generation += 1;
}

/**
 * Whether one record's *current* value has reached the account — the
 * per-entry status a "synced to your account" indicator needs (see
 * `FlowHistoryList`'s History tab), as distinct from the coarse,
 * whole-collection question `isToolRecordSyncEnabled` answers.
 *
 * `"unknown"` when this collection has no baseline yet to compare against —
 * before the first post-sign-in hydrate, or while signed out/sync disabled —
 * since neither "synced" nor "pending" would be honest without one.
 * `"pending"` covers both a record that has never reached the account and
 * one whose value has changed locally since it last did. The comparison
 * mirrors `flushToolRecordCollection`'s own diff exactly: the record is
 * "synced" only if its id is in the snapshot *and* its serialized value
 * still matches what last landed.
 */
export type ToolRecordSyncStatus = "synced" | "pending" | "unknown";

export function getToolRecordSyncStatus(
  collectionKey: string,
  record: unknown,
): ToolRecordSyncStatus {
  const collection = findToolRecordCollection(collectionKey);
  if (!collection) return "unknown";
  const snapshot = snapshots.get(collectionKey);
  if (!snapshot) return "unknown";
  const id = toolRecordId(collection, record);
  if (id === null) return "unknown";
  try {
    return snapshot.get(id) === JSON.stringify(record) ? "synced" : "pending";
  } catch {
    // A record carrying a cycle or a BigInt, same as `snapshotOf` guards against.
    return "unknown";
  }
}

/**
 * Whether a whole collection's local store matches the account — the
 * tool-level companion to {@link getToolRecordSyncStatus}, for a "Saved to
 * your account" badge on a tool's page.
 *
 * `"synced"` only when every syncable record's current value is what last
 * landed *and* nothing the account holds has been deleted locally since;
 * `"pending"` otherwise. `"unknown"` without a baseline, for the same reason
 * as the per-record check. An unchanged raw store short-circuits to
 * `"synced"` without parsing, so polling this is cheap.
 */
export function getToolRecordCollectionSyncStatus(collectionKey: string): ToolRecordSyncStatus {
  const collection = findToolRecordCollection(collectionKey);
  if (!collection) return "unknown";
  const snapshot = snapshots.get(collectionKey);
  if (!snapshot) return "unknown";
  if (rawSnapshots.get(collectionKey) === rawOf(collection)) return "synced";
  const current = snapshotLocalToolRecords(collection);
  if (current.size !== snapshot.size) return "pending";
  for (const [id, json] of current) {
    if (snapshot.get(id) !== json) return "pending";
  }
  // A delete carried over from an earlier page isn't in the snapshot.
  return readPendingToolRecordChanges(collectionKey).deletes.size > 0 ? "pending" : "synced";
}

/** What one collection's flush sent. */
export interface ToolRecordFlushResult {
  collection: string;
  /** Records created or changed since the last flush, and pushed. */
  pushed: number;
  /** Record ids gone from the store, and deleted from the account. */
  deleted: number;
  /** Why the flush stopped early, if it did. */
  error?: string;
}

/**
 * Pushes one collection's local changes to the account.
 *
 * A failure leaves that collection's snapshot un-advanced for whatever did not
 * land, so the next tick retries it rather than silently dropping the change —
 * the one behaviour a sync like this must not get wrong. What did not land is
 * also on the persisted pending list, so the next page load retries it too.
 *
 * @param collectionKey - A key from `TOOL_RECORD_COLLECTIONS`.
 * @returns What it sent.
 */
export async function flushToolRecordCollection(
  collectionKey: string,
): Promise<ToolRecordFlushResult> {
  const collection = findToolRecordCollection(collectionKey);
  if (!collection) {
    return { collection: collectionKey, pushed: 0, deleted: 0, error: "Unknown collection." };
  }
  if (!isToolRecordSyncEnabled() || typeof fetch === "undefined") {
    return { collection: collectionKey, pushed: 0, deleted: 0 };
  }

  // Records that haven't loaded yet would be taken for deleted ones.
  if (!isToolRecordStoreLoaded(collection)) {
    return { collection: collectionKey, pushed: 0, deleted: 0 };
  }

  // Cheap path: the store is byte-identical to when its snapshot was taken, so
  // there is nothing to diff. Only valid once a snapshot exists — an unseen
  // collection has to be walked even if its raw value happens to match.
  const raw = rawOf(collection);
  if (snapshots.has(collectionKey) && rawSnapshots.get(collectionKey) === raw) {
    return { collection: collectionKey, pushed: 0, deleted: 0 };
  }

  notePendingChanges(collection);
  const pending = readPendingToolRecordChanges(collectionKey);
  const previous = snapshots.get(collectionKey) ?? new Map<string, string>();
  const current = snapshotLocalToolRecords(collection);

  const changed: unknown[] = [];
  // Records the account will not accept at any size, held back from the batch
  // but still baselined below. The route rejects an entire PUT if one record
  // in it is over the cap, so sending an oversized record would cost every
  // *other* changed record in that collection its sync — and, because the
  // snapshot would not advance, it would do so again on every tick, forever.
  const oversized: string[] = [];
  for (const [id, data] of current) {
    // A pending record is sent even when it matches the snapshot: an edit whose
    // save got no answer may have landed before the user changed it back.
    if (previous.get(id) === data && !pending.saves.has(id)) continue;
    if (data.length > MAX_TOOL_RECORD_BYTES) {
      oversized.push(id);
      continue;
    }
    try {
      changed.push(JSON.parse(data));
    } catch {
      // Unreachable in practice — `data` is this module's own JSON.stringify.
    }
  }
  const removed = [...new Set([...previous.keys(), ...pending.deletes])].filter((id) => !current.has(id));

  if (changed.length === 0 && removed.length === 0) {
    rawSnapshots.set(collectionKey, raw);
    opened.delete(collectionKey);
    if (oversized.length > 0) {
      // Baseline them anyway: they stay local, and if one is later edited down
      // under the cap its JSON changes and the next flush picks it up.
      const baselined = new Map(previous);
      for (const id of oversized) baselined.set(id, current.get(id) ?? "");
      snapshots.set(collectionKey, baselined);
      return {
        collection: collectionKey,
        pushed: 0,
        deleted: 0,
        error: oversizedToolRecordsMessage(oversized.length),
      };
    }
    return { collection: collectionKey, pushed: 0, deleted: 0 };
  }

  // Advance the snapshot only for what the account actually accepted, so a
  // half-failed flush retries the remainder on the next tick.
  const landed = new Map(previous);
  const startedIn = generation;
  for (const id of oversized) landed.set(id, current.get(id) ?? "");
  const savedIds: string[] = [];
  const deletedIds: string[] = [];
  // A failed write, which must re-diff next tick. Distinct from the oversized
  // note below: that one is reported but is not a reason to retry, since
  // re-sending the same too-large record would fail identically.
  let writeError: string | undefined;

  try {
    for (let from = 0; from < changed.length; from += MAX_TOOL_RECORDS_PER_PUSH) {
      const batch = changed.slice(from, from + MAX_TOOL_RECORDS_PER_PUSH);
      // The diff above stays keyed off the raw local JSON — a secret-only
      // edit must still count as a change — but what actually goes out is
      // redacted, for the one collection that defines it.
      const payload = collection.redact ? batch.map(collection.redact) : batch;
      await saveToolRecordsToAccount(collectionKey, payload);
      for (const record of batch) {
        const id = toolRecordId(collection, record);
        if (id === null) continue;
        landed.set(id, current.get(id) ?? "");
        savedIds.push(id);
      }
    }
    for (const id of removed) {
      await deleteToolRecordFromAccount(collectionKey, id);
      landed.delete(id);
      deletedIds.push(id);
    }
  } catch (caught: unknown) {
    writeError = caught instanceof Error ? caught.message : String(caught);
    // A session that expired mid-visit. Switch sending off, exactly as
    // `tool-record-mirror` does on its own 401, rather than pushing every
    // remaining collection at an endpoint that will keep refusing it. The
    // watcher stays attached: from here its ticks only list what changes, so
    // signing in again sends it instead of reverting it.
    if (caught instanceof ToolRecordSyncError && caught.status === 401) {
      setToolRecordSyncEnabled(false);
    }
  }

  // A sign-out while this was sending forgot every snapshot; putting this one
  // back would baseline the next account against this one's records.
  if (generation !== startedIn) {
    return { collection: collectionKey, pushed: savedIds.length, deleted: deletedIds.length };
  }

  // A record changed again while its save was in flight stays pending.
  const now = snapshotLocalToolRecords(collection);
  updatePendingToolRecordChanges(collectionKey, {
    settled: [
      ...savedIds.filter((id) => now.get(id) === landed.get(id)),
      ...deletedIds.filter((id) => !now.has(id)),
    ],
  });

  // Only when every write landed: a partial flush must re-diff next tick rather
  // than be skipped by the raw pre-check.
  if (writeError === undefined) {
    rawSnapshots.set(collectionKey, raw);
    opened.delete(collectionKey);
  } else {
    const seen = opened.get(collectionKey) ?? (snapshots.has(collectionKey) ? undefined : new Map(current));
    if (seen) {
      for (const id of savedIds) seen.set(id, current.get(id) ?? "");
      for (const id of deletedIds) seen.delete(id);
      opened.set(collectionKey, seen);
    }
    rawSnapshots.delete(collectionKey);
  }
  snapshots.set(collectionKey, landed);

  const error =
    writeError ??
    (oversized.length > 0
      ? oversizedToolRecordsMessage(oversized.length)
      : undefined);
  return {
    collection: collectionKey,
    pushed: savedIds.length,
    deleted: deletedIds.length,
    ...(error ? { error } : {}),
  };
}

/**
 * Flushes every collection in the catalog, in order.
 *
 * Sequential rather than `Promise.all` for the same reason `useToolRecordSync`
 * hydrates sequentially: a tab that has been open a while should not answer a
 * visibility change with ninety simultaneous writes.
 *
 * With sending switched off by an expired session, it only lists the changes.
 *
 * @returns One result per collection that had something to send.
 */
export async function flushToolRecords(): Promise<ToolRecordFlushResult[]> {
  // All of them before the first request, and even while an earlier flush is
  // still running: a closing page gets no further than its first `await`.
  notePendingToolRecordChanges();
  if (!isToolRecordSyncEnabled() || flushing) return [];
  flushing = true;
  try {
    const results: ToolRecordFlushResult[] = [];
    for (const collection of TOOL_RECORD_COLLECTIONS) {
      if (!isToolRecordSyncEnabled()) break;
      const result = await flushToolRecordCollection(collection.key);
      if (result.pushed > 0 || result.deleted > 0 || result.error) results.push(result);
    }
    return results;
  } finally {
    flushing = false;
  }
}

/**
 * Starts watching every catalog collection for local changes.
 *
 * Flushes on an interval, on a cross-tab `storage` event, and when the tab is
 * hidden or unloaded — the last of those being what saves the change a user
 * made immediately before closing the laptop.
 *
 * Idempotent: calling it again while running restarts the timers rather than
 * stacking a second watcher, which matters because `ToolRecordSyncProvider`
 * mounts in both the shell document and each dock frame.
 *
 * @param onFlush - Called with a tick's results, when it had any worth
 * reporting (something pushed, deleted, or held back — see
 * {@link flushToolRecords}). This is the only way a caller learns about a
 * background-tick failure, e.g. a record that grew past
 * `MAX_TOOL_RECORD_BYTES` after the tab's initial reconcile: nothing else
 * surfaces it, since the tick that finds it runs on its own, unobserved
 * timer rather than in response to a call the caller is awaiting.
 * @returns A function that stops the watcher.
 */
export function startToolRecordAutoSync(
  onFlush?: (results: ToolRecordFlushResult[]) => void,
): () => void {
  stopToolRecordAutoSync();
  if (typeof window === "undefined") return () => {};
  // Already loaded after a merge; a page that skipped it still has to load it.
  void loadBulkStorage();
  rememberOpenedToolRecords();
  // Only for the time before this watcher, which handles those writes itself.
  writtenElsewhere.clear();

  const tick = () => {
    void flushToolRecords().then((results) => {
      if (onFlush && results.length > 0) onFlush(results);
    });
  };

  const interval = setInterval(tick, TOOL_RECORD_AUTO_SYNC_INTERVAL_MS);
  const onStorage = (event: StorageEvent) => {
    // `null` is `localStorage.clear()` per the StorageEvent spec, which can
    // have emptied any store; anything else only matters if it is a store the
    // catalog names.
    const written = collectionsWritten(event);
    if (written.length === 0) return;
    // Panels dispatch this event by hand after their own writes; only the
    // browser's own events come from another document.
    if (!isToolRecordSyncEnabled() && event.isTrusted) {
      for (const collection of written) skipOtherDocumentsWrite(collection, event);
      return;
    }
    tick();
  };
  const onHide = () => {
    if (document.visibilityState === "hidden") tick();
  };

  window.addEventListener("storage", onStorage);
  window.addEventListener("pagehide", tick);
  document.addEventListener("visibilitychange", onHide);

  stop = () => {
    clearInterval(interval);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("pagehide", tick);
    document.removeEventListener("visibilitychange", onHide);
    stop = null;
  };
  return stop;
}

/** Stops the watcher, if one is running. Safe to call when none is. */
export function stopToolRecordAutoSync(): void {
  stop?.();
}

/** Whether a watcher is currently attached. */
export function isToolRecordAutoSyncRunning(): boolean {
  return stop !== null;
}
