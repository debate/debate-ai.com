/**
 * @fileoverview The write half of the shared tool-record sync: fire-and-forget
 * mirroring of a tool's local `localStorage` writes up to the signed-in user's
 * account, plus the local read/write/hydrate helpers the account merge uses.
 *
 * Why a mirror rather than a hook per tool: the stores in
 * `account-sync/toolRecordCollections.ts` are written from all over their packages —
 * panels, hooks, CSV importers, undo stacks, one tool's store writing
 * another's (a judge round record rebuilds its judge profile). Threading an
 * "and also sync it" callback through every one of those call sites would
 * have been a large, mechanical change to a dozen packages, and every future
 * call site would have to remember to do it. Instead each store's own
 * `save*`/`delete*` functions — the one place every write already funnels
 * through — call `mirrorToolRecord*`, and the network side stays here.
 *
 * A store that has *not* been wired that way still syncs:
 * `account-sync/tool-record-auto-sync.ts` watches every collection in the catalog and
 * flushes what changed. These calls are the fast path on top of that — the
 * difference between reaching the account on the click and reaching it at the
 * watcher's next tick — not the thing that makes a collection sync at all.
 *
 * Two properties make that safe to call from a pure state module:
 *
 * - **Off by default.** Nothing syncs until `setToolRecordSyncEnabled(true)`,
 *   which the app's `ToolRecordSyncProvider` calls only once `useSession`
 *   reports a signed-in user. A signed-out browser, a server render and a unit
 *   test therefore make no requests at all — the stores stay exactly as
 *   local-only as they were.
 * - **Never throws, never blocks.** A mirror call returns immediately and its
 *   failure is swallowed, keeping this repo's "local apply is never blocked by
 *   a sync failure" convention. A `401` (a session that expired mid-visit)
 *   additionally switches syncing back off rather than retrying every write
 *   against an endpoint that will keep refusing.
 *
 * @module account-sync/tool-record-mirror
 */

import {
  findToolRecordCollection,
  mergeToolRecords,
  toolRecordId,
  toolRecordsMissingRemotely,
  MAX_TOOL_RECORD_BYTES,
  MAX_TOOL_RECORDS_PER_PUSH,
  type ToolRecordCollection,
} from "./toolRecordCollections";
import {
  ToolRecordSyncError,
  clearToolRecordsInAccount,
  deleteToolRecordFromAccount,
  fetchAllToolRecords,
  type ToolRecordBulkResult,
  listToolRecords,
  saveToolRecordToAccount,
  saveToolRecordsToAccount,
} from "./tool-records-client";
import { isSampleToolRecord } from "./sampleRecords";
import {
  bulkStorage,
  isBulkStorageKey,
  isBulkStorageLoaded,
  loadBulkStorage,
  refreshBulkItem,
} from "./bulk-storage";
import {
  readPendingToolRecordChanges,
  updatePendingToolRecordChanges,
} from "./pending-tool-record-changes";
import {
  readSyncedIdBaseline,
  toolRecordsDeletedRemotely,
  writeSyncedIdBaseline,
} from "./synced-id-baseline";

/** Whether writes mirror to the account. Off until the app says otherwise. */
let syncEnabled = false;

/**
 * The in-flight (or settled) bulk read of every collection, while a reconcile
 * is running. `null` when none is.
 *
 * Reconciling the catalog one collection at a time is one GET per collection,
 * and there are now dozens of them — a request storm on every sign-in, for
 * rows that all live in one table. {@link beginToolRecordPrefetch} fetches
 * them together and each `hydrateToolRecords` call reads its slice out of the
 * shared promise instead of making its own request.
 */
let prefetch: Promise<ToolRecordBulkResult> | null = null;

/** Reports a mirror failure, when the host has asked to hear about them. */
let onMirrorError: ((collection: string, error: unknown) => void) | null = null;

/**
 * Turns account mirroring on or off for every collection at once.
 *
 * Called by the app with `true` once a signed-in session is known, and with
 * `false` on sign-out — after which the tools go back to being purely local,
 * with this browser's copy of each store left in place.
 *
 * @param enabled - Whether subsequent local writes mirror to the account.
 */
export function setToolRecordSyncEnabled(enabled: boolean): void {
  syncEnabled = enabled;
}

/** Whether local writes are currently mirroring to an account. */
export function isToolRecordSyncEnabled(): boolean {
  return syncEnabled;
}

/**
 * Registers a callback for mirror failures, so a host can surface "this
 * didn't reach your account" without any store having to know how. Pass
 * `null` to clear it.
 *
 * @param handler - Called with the collection key and the thrown error.
 */
export function setToolRecordMirrorErrorHandler(
  handler: ((collection: string, error: unknown) => void) | null,
): void {
  onMirrorError = handler;
}

/**
 * Starts one bulk read of every synced collection, for the reconcile about to
 * run. Subsequent {@link hydrateToolRecords} calls read from it rather than
 * fetching their own collection.
 *
 * Safe to call when one is already in flight: the existing prefetch is reused,
 * so the shell document and each dock frame share a single request.
 */
export function beginToolRecordPrefetch(): void {
  if (prefetch !== null) return;
  prefetch = fetchAllToolRecords();
}

/**
 * Discards the prefetch, so the next reconcile fetches fresh. Called when one
 * finishes — holding the payload past that would serve a later `resync()` the
 * records as they were at sign-in.
 */
export function endToolRecordPrefetch(): void {
  prefetch = null;
}

/**
 * This collection's records from the bulk prefetch: the records, `null` when
 * the prefetch found the caller signed out, or `undefined` when there is no
 * usable prefetch and the caller should fetch the collection itself.
 *
 * A prefetch that could not be read deliberately reads as "no prefetch"
 * rather than "no records": a request that never landed must not be allowed
 * to look like an empty account, since the merge would then adopt nothing and
 * the push would re-upload everything.
 *
 * @throws {ToolRecordSyncError} When the prefetch hit a server error. Falling
 *   back to one GET per collection then would send dozens of requests at a
 *   server that just failed one, so this collection's reconcile fails instead
 *   and the next one retries.
 */
async function prefetchedRecords(collectionKey: string): Promise<unknown[] | null | undefined> {
  if (prefetch === null) return undefined;
  const result = await prefetch;
  switch (result.status) {
    case "ok":
      // A collection absent from a *successful* response genuinely has no records.
      return result.records[collectionKey] ?? [];
    case "signed-out":
      return null;
    case "unavailable":
      throw new ToolRecordSyncError(
        "Your synced tool data could not be loaded right now; it will retry on your next visit.",
        result.httpStatus || 503,
      );
    case "unsupported":
      return undefined;
  }
}

/** Runs a mirror request, swallowing failure and standing down on a 401. */
function mirror(collection: string, run: () => Promise<void>): void {
  if (!syncEnabled || typeof fetch === "undefined") return;
  void run().catch((error: unknown) => {
    // A session that expired mid-visit would otherwise have every subsequent
    // write retry against an endpoint that will keep refusing it. Checked on
    // the status rather than the message: the route's 401 body is prose
    // ("Sign in to …"), which no pattern-match on the text would catch.
    if (error instanceof ToolRecordSyncError && error.status === 401) syncEnabled = false;
    onMirrorError?.(collection, error);
  });
}

/**
 * Mirrors one record's local save up to the account. A no-op when syncing is
 * off, or when the record carries no id to key it by.
 *
 * @param collectionKey - A key from `TOOL_RECORD_COLLECTIONS`.
 * @param record - The record just written locally.
 */
export function mirrorToolRecordSave(collectionKey: string, record: unknown): void {
  if (!syncEnabled) return;
  const collection = findToolRecordCollection(collectionKey);
  if (!collection) return;
  const id = toolRecordId(collection, record);
  if (id === null) return;
  const payload = collection.redact ? collection.redact(record) : record;
  mirror(collectionKey, () => saveToolRecordToAccount(collectionKey, id, payload));
}

/**
 * Mirrors a local delete up to the account.
 *
 * @param collectionKey - A key from `TOOL_RECORD_COLLECTIONS`.
 * @param recordId - The id just removed locally.
 */
export function mirrorToolRecordDelete(collectionKey: string, recordId: string): void {
  if (!syncEnabled || !findToolRecordCollection(collectionKey)) return;
  mirror(collectionKey, () => deleteToolRecordFromAccount(collectionKey, recordId));
}

/**
 * Mirrors a bulk local write — a CSV import, or a store rewritten wholesale —
 * as one request rather than one per record.
 *
 * @param collectionKey - A key from `TOOL_RECORD_COLLECTIONS`.
 * @param records - The records just written locally.
 */
export function mirrorToolRecordsSave(collectionKey: string, records: readonly unknown[]): void {
  if (!syncEnabled) return;
  const collection = findToolRecordCollection(collectionKey);
  if (!collection) return;
  // The route refuses the whole batch if any record lacks its id field.
  // Dropping the unsyncable ones here means one odd row can't cost a CSV
  // import its entire sync — those rows stay local, which is where they were.
  const syncable = records.filter(
    (record) => toolRecordId(collection, record) !== null && !isSampleToolRecord(collection, record),
  );
  if (syncable.length === 0) return;
  const payload = collection.redact ? syncable.map(collection.redact) : syncable;
  mirror(collectionKey, () => saveToolRecordsToAccount(collectionKey, payload));
}

/**
 * Mirrors a local "clear everything" up to the account.
 *
 * @param collectionKey - A key from `TOOL_RECORD_COLLECTIONS`.
 */
export function mirrorToolRecordsClear(collectionKey: string): void {
  if (!syncEnabled || !findToolRecordCollection(collectionKey)) return;
  mirror(collectionKey, () => clearToolRecordsInAccount(collectionKey));
}

/** How long a merge waits for the bulk store before leaving that collection for later, in ms. */
const BULK_STORE_TIMEOUT_MS = 5_000;

/**
 * Where a collection's store is kept: the bulk store (IndexedDB) for the few
 * keys that live there, `localStorage` for the rest. The bulk store removes the
 * `localStorage` copy of its keys, so reading one there would look as if the
 * user had deleted every record.
 */
function storageFor(collection: ToolRecordCollection): Pick<Storage, "getItem" | "setItem"> | null {
  if (isBulkStorageKey(collection.storageKey)) return bulkStorage;
  return typeof localStorage === "undefined" ? null : localStorage;
}

/** A collection's stored string as it stands, or `null` when it has none. */
export function readStoredToolRecords(collection: ToolRecordCollection): string | null {
  try {
    return storageFor(collection)?.getItem(collection.storageKey) ?? null;
  } catch {
    return null;
  }
}

/**
 * Whether a collection's store can be compared with the account. A bulk store
 * loads in the background, and until it has, its records only look missing.
 */
export function isToolRecordStoreLoaded(collection: ToolRecordCollection): boolean {
  return !isBulkStorageKey(collection.storageKey) || isBulkStorageLoaded();
}

/**
 * Loads a bulk collection's store and picks up what other tabs wrote to it.
 *
 * @returns False when the browser didn't answer in time. The merge walks the
 *   catalog in order, so one stuck store must not hold up every other tool.
 */
async function prepareToolRecordStore(collection: ToolRecordCollection): Promise<boolean> {
  if (!isBulkStorageKey(collection.storageKey)) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, BULK_STORE_TIMEOUT_MS);
  });
  await Promise.race([loadBulkStorage().then(() => refreshBulkItem(collection.storageKey)), timeout]);
  clearTimeout(timer);
  return isBulkStorageLoaded();
}

/**
 * Reads a collection's records straight out of this browser's store.
 *
 * Deliberately by storage key rather than through the owning package's
 * `list*` helper: `debate-search-evidence` is a low-level package that the tool packages
 * depend on, and hydration must work whether or not the tool's own module has
 * been imported yet.
 *
 * @param collection - The collection to read.
 * @returns Its records, or `[]` when there is no store (or no localStorage).
 */
export function readLocalToolRecords(collection: ToolRecordCollection): unknown[] {
  return parseToolRecords(collection, readStoredToolRecords(collection));
}

/** The records in one stored string of a collection, or `[]` when it is empty or unreadable. */
function parseToolRecords(collection: ToolRecordCollection, raw: string | null): unknown[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (collection.codec) return collection.codec.decode(parsed);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Serializes a collection's local store by record id, dropping records the
 * sync cannot key (which stay local, exactly as {@link mirrorToolRecordsSave}
 * leaves them) and collapsing duplicate ids the way the route's own batch does.
 *
 * @param collection - The collection to read.
 */
export function snapshotLocalToolRecords(collection: ToolRecordCollection): Map<string, string> {
  return snapshotRecords(collection, readLocalToolRecords(collection));
}

/**
 * The same snapshot, taken from a stored string rather than the store as it is
 * now: what a `storage` event says a store held before or after a write.
 *
 * @param collection - The collection the string belongs to.
 * @param raw - The stored string, or `null` when there was none.
 */
export function snapshotStoredToolRecords(
  collection: ToolRecordCollection,
  raw: string | null,
): Map<string, string> {
  return snapshotRecords(collection, parseToolRecords(collection, raw));
}

function snapshotRecords(collection: ToolRecordCollection, records: readonly unknown[]): Map<string, string> {
  const byId = new Map<string, string>();
  for (const record of records) {
    const id = toolRecordId(collection, record);
    // Sample data (see `sampleRecords.ts`) stays in this browser.
    if (id === null || byId.has(id) || isSampleToolRecord(collection, record)) continue;
    try {
      byId.set(id, JSON.stringify(record));
    } catch {
      // A record carrying a cycle or a BigInt cannot be sent to the account at
      // all; leaving it out of the snapshot keeps it local rather than
      // retrying a serialization that will keep failing.
    }
  }
  return byId;
}

/** What the sync-status UI shows for records over the account's size cap. */
export function oversizedToolRecordsMessage(count: number): string {
  return `${count} record(s) too large to sync; kept in this browser.`;
}

/**
 * Writes a collection's records back to this browser's store and tells any
 * mounted panel to re-read.
 *
 * The panels already refresh on the `storage` event (see each package's
 * `live-update.ts`), but the browser fires that only in *other* tabs — never
 * in the one that wrote. Dispatching the same event by hand is what makes an
 * account merge show up in the open tool without every panel needing to know
 * this sync exists.
 *
 * @param collection - The collection to write.
 * @param records - The records to store.
 */
export function writeLocalToolRecords(
  collection: ToolRecordCollection,
  records: readonly unknown[],
): void {
  const storage = storageFor(collection);
  if (!storage) return;
  const newValue = JSON.stringify(collection.codec ? collection.codec.encode(records) : records);
  storage.setItem(collection.storageKey, newValue);

  if (typeof window === "undefined" || typeof StorageEvent === "undefined") return;
  try {
    window.dispatchEvent(
      new StorageEvent("storage", { key: collection.storageKey, newValue, storageArea: localStorage }),
    );
  } catch {
    // A host without a constructible StorageEvent just doesn't live-update;
    // the merged records are already in the store either way.
  }
}

/** What one collection's account merge did, for the sync-status UI. */
export interface ToolRecordHydrationResult {
  collection: string;
  /** Records adopted from the account into this browser. */
  adopted: number;
  /** Local-only records pushed up to the account. */
  pushed: number;
  /**
   * Local records dropped because another device deleted them (only for a
   * collection with `propagateRemoteDeletes`; absent when none were).
   */
  removed?: number;
  /** False when the account had nothing to say — signed out, or a failure. */
  synced: boolean;
  /** Why it didn't sync, when `synced` is false and it wasn't a sign-out. */
  error?: string;
  /**
   * Ids of local records the account still lacks because their push failed, so
   * the watcher's baseline can leave them out and send them at its next tick.
   */
  unsent?: string[];
}

/** Options for {@link hydrateToolRecords}. */
export interface HydrateToolRecordsOptions {
  /**
   * The signed-in account's id. Needed for `propagateRemoteDeletes`: the
   * baseline of ids the account held last time is stored per account, so
   * without an id the merge stays a plain union.
   */
  accountId?: string | null;
  /**
   * The store as it was before this merge was asked for, by record id
   * (`toolRecordsBeforeMerge`). What differs from it by the time the account
   * answers was edited here meanwhile, and is kept over the account's copy.
   */
  before?: ReadonlyMap<string, string>;
  /**
   * Called with the store's records, by id, once the merge has written them and
   * before it sends anything (`rememberMergedToolRecords`).
   */
  onMerged?: (records: ReadonlyMap<string, string>) => void;
}

/**
 * Puts what changed in a store since `before` on the pending list, so the merge
 * keeps it. A record that already matches the account's copy is left out: the
 * shell and its dock frames share one store, so it may be a record another
 * document's merge just adopted.
 *
 * @param remote - The account's records, or `null` when it didn't answer.
 */
function noteEditsDuringMerge(
  collection: ToolRecordCollection,
  before: ReadonlyMap<string, string>,
  remote: readonly unknown[] | null,
): void {
  const current = snapshotLocalToolRecords(collection);
  const held = new Map(remote?.map((record) => [toolRecordId(collection, record), JSON.stringify(record)]));
  updatePendingToolRecordChanges(collection.key, {
    saved: [...current].filter(([id, data]) => before.get(id) !== data && held.get(id) !== data).map(([id]) => id),
    deleted: [...before.keys()].filter((id) => !current.has(id) && (remote === null || held.has(id))),
  });
}

/**
 * Reconciles one collection between this browser and the account: adopt what
 * the account has, push up what only this browser has (see
 * `mergeToolRecords`), and leave local storage holding the union.
 *
 * For a collection with `propagateRemoteDeletes` and a known `accountId`, a
 * local record the account held at the last merge but no longer holds was
 * deleted on another device: it is dropped here instead of being pushed back.
 *
 * A record this browser changed or deleted without the account confirming it
 * (see `pending-tool-record-changes.ts`) keeps this browser's side and is sent
 * again, rather than being overwritten or brought back by the account's older
 * copy. A collection with its own `merge` or `prefer` already decides between
 * two copies, so there only unconfirmed deletes are treated specially. With
 * `before`, that includes what was changed while the account was answering.
 *
 * Never throws — a browser that can't reach the account keeps working against
 * its local store, which is what it did before any of this existed.
 *
 * @param collectionKey - A key from `TOOL_RECORD_COLLECTIONS`.
 * @param options - See {@link HydrateToolRecordsOptions}.
 * @returns What the merge did.
 */
export async function hydrateToolRecords(
  collectionKey: string,
  options: HydrateToolRecordsOptions = {},
): Promise<ToolRecordHydrationResult> {
  const collection = findToolRecordCollection(collectionKey);
  if (!collection) {
    return { collection: collectionKey, adopted: 0, pushed: 0, synced: false, error: "Unknown collection." };
  }

  if (!(await prepareToolRecordStore(collection))) {
    return {
      collection: collectionKey,
      adopted: 0,
      pushed: 0,
      synced: false,
      error: "This browser's storage didn't answer.",
    };
  }

  let remote: unknown[] | null;
  try {
    const prefetched = await prefetchedRecords(collectionKey);
    remote = prefetched === undefined ? await listToolRecords(collectionKey) : prefetched;
  } catch (error: unknown) {
    if (options.before) noteEditsDuringMerge(collection, options.before, null);
    return {
      collection: collectionKey,
      adopted: 0,
      pushed: 0,
      synced: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  if (options.before) noteEditsDuringMerge(collection, options.before, remote);

  // Signed out: nothing to merge, and nothing to push to.
  if (remote === null) {
    return { collection: collectionKey, adopted: 0, pushed: 0, synced: false };
  }

  const stored = readLocalToolRecords(collection);
  const accountId = collection.propagateRemoteDeletes ? options.accountId ?? null : null;
  const deletedElsewhere = accountId
    ? toolRecordsDeletedRemotely(collection, stored, remote, readSyncedIdBaseline(accountId, collectionKey))
    : new Set<string>();
  const local =
    deletedElsewhere.size === 0
      ? stored
      : stored.filter((record) => {
          const id = toolRecordId(collection, record);
          return id === null || !deletedElsewhere.has(id);
        });
  const removed = stored.length - local.length;

  const localIds = new Set(local.map((record) => toolRecordId(collection, record)));
  const pending = readPendingToolRecordChanges(collectionKey);
  const keepsOwnCopies = !collection.merge && !collection.prefer;
  const pendingDeletes = [...pending.deletes].filter((id) => !localIds.has(id));
  const ownSide = new Set(pendingDeletes);
  if (keepsOwnCopies) {
    for (const id of pending.saves) if (localIds.has(id)) ownSide.add(id);
  }
  // Hiding the account's copy of those records is all the merge needs: a local
  // edit then reads as local-only (kept, and pushed), a local delete as gone.
  const mergeable =
    ownSide.size === 0
      ? remote
      : remote.filter((record) => {
          const id = toolRecordId(collection, record);
          return id === null || !ownSide.has(id);
        });
  const merged = mergeToolRecords(collection, local, mergeable);
  const missing = toolRecordsMissingRemotely(collection, local, mergeable).filter(
    (record) => !isSampleToolRecord(collection, record),
  );

  if (merged.length !== stored.length || remote.length > 0 || removed > 0) {
    writeLocalToolRecords(collection, merged);
  }

  // The route refuses a whole batch over one oversized record or over its
  // count cap, so neither may cost the rest of the store its sync.
  const oversized: unknown[] = [];
  const sendable: unknown[] = [];
  for (const record of missing) {
    (JSON.stringify(record).length > MAX_TOOL_RECORD_BYTES ? oversized : sendable).push(record);
  }

  const written = snapshotLocalToolRecords(collection);
  options.onMerged?.(written);
  const landed: unknown[] = [];
  const confirmedDeletes = new Set<string>();
  let writeError: string | undefined;
  try {
    for (let from = 0; from < sendable.length; from += MAX_TOOL_RECORDS_PER_PUSH) {
      const batch = sendable.slice(from, from + MAX_TOOL_RECORDS_PER_PUSH);
      await saveToolRecordsToAccount(collectionKey, collection.redact ? batch.map(collection.redact) : batch);
      landed.push(...batch);
    }
    const remoteIds = new Set(remote.map((record) => toolRecordId(collection, record)));
    for (const id of pendingDeletes) {
      if (remoteIds.has(id)) await deleteToolRecordFromAccount(collectionKey, id);
      confirmedDeletes.add(id);
    }
  } catch (error: unknown) {
    writeError = error instanceof Error ? error.message : String(error);
  }

  const idsOf = (records: readonly unknown[]) =>
    records.map((record) => toolRecordId(collection, record)).filter((id): id is string => id !== null);
  const landedJson = new Map(landed.map((record) => [toolRecordId(collection, record), JSON.stringify(record)]));
  const unsent = new Set(idsOf(missing).filter((id) => !landedJson.has(id)));

  if (sendable.length > 0 || pending.saves.size > 0 || pending.deletes.size > 0) {
    // A record may have changed, here or in another document, while this was sending.
    const now = snapshotLocalToolRecords(collection);
    updatePendingToolRecordChanges(collectionKey, {
      settled: [
        ...[...pending.saves].filter((id) =>
          landedJson.has(id) ? now.get(id) === landedJson.get(id) : !unsent.has(id),
        ),
        ...[...pending.deletes].filter((id) => localIds.has(id) || (confirmedDeletes.has(id) && !now.has(id))),
      ],
      saved: [...now].filter(([id, data]) => written.get(id) !== data).map(([id]) => id),
      deleted: [...written.keys()].filter((id) => !now.has(id)),
    });
  }

  // What the account holds once this merge is done: its own records, plus the
  // ones that were pushed. A record whose push failed is left out, so it can
  // never be mistaken for one deleted elsewhere.
  if (accountId) {
    const held = new Set([...idsOf(remote), ...idsOf(landed)]);
    for (const id of confirmedDeletes) held.delete(id);
    writeSyncedIdBaseline(accountId, collectionKey, held);
  }

  const error = writeError ?? (oversized.length > 0 ? oversizedToolRecordsMessage(oversized.length) : undefined);
  return {
    collection: collectionKey,
    adopted: merged.length - local.length,
    pushed: landed.length,
    ...(removed > 0 ? { removed } : {}),
    synced: true,
    ...(error ? { error } : {}),
    ...(unsent.size > 0 ? { unsent: [...unsent] } : {}),
  };
}
