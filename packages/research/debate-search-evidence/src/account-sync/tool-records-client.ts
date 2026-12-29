/**
 * @fileoverview Network calls for the shared tool-record sync — the
 * `/api/tool-records/[collection]` route pair backing every collection in
 * `account-sync/toolRecordCollections.ts`.
 *
 * Kept separate from that module's pure helpers so those stay unit-testable
 * without mocking `fetch`, mirroring `tournament-results-client.ts`'s split
 * from `savedTournamentResults.ts`.
 *
 * `listToolRecords` resolves to `null` (rather than throwing) on a `401`, so
 * a signed-out browser falls back to localStorage-only rather than showing an
 * error — the same contract `listSavedTournamentResults` has. The write calls
 * throw a {@link ToolRecordSyncError}, since their caller has already applied
 * the change locally: a failed cloud sync is reported but never blocks local
 * saving. That error carries the HTTP `status` rather than only a message, so
 * the mirror can tell "your session expired" (stop trying) from "D1 hiccuped"
 * (the next write is worth attempting) without pattern-matching prose.
 *
 * @module account-sync/tool-records-client
 */

const BASE_ENDPOINT = "/api/tool-records";

/** A failed tool-record sync request, carrying the response status. */
export class ToolRecordSyncError extends Error {
  constructor(
    message: string,
    /** HTTP status of the refusing response. */
    readonly status: number,
  ) {
    super(message);
    this.name = "ToolRecordSyncError";
  }
}

/** The route for one collection. */
function collectionEndpoint(collection: string, base = BASE_ENDPOINT): string {
  return `${base}/${encodeURIComponent(collection)}`;
}

/**
 * How many server errors in a row a collection's writes may hit before they
 * pause, and how long the first pause lasts (it doubles per further failure,
 * up to {@link MAX_WRITE_BACKOFF_MS}).
 *
 * One 5xx is a D1 hiccup and the next write is worth sending at once. A
 * collection whose every write fails is not: the auto-sync watcher re-diffs it
 * every tick, so a route that is broken in production (the missing unique
 * index behind `debateVideoWatchHistory`'s 500s) would otherwise be retried
 * every 15 seconds for as long as the tab stays open, filling the console and
 * the Worker logs with the same failure. Pausing keeps the record local and
 * un-synced — the snapshot still has not advanced — so it goes up once the
 * pause ends and the route works again.
 */
export const WRITE_FAILURES_BEFORE_BACKOFF = 3;
export const WRITE_BACKOFF_MS = 60_000;
export const MAX_WRITE_BACKOFF_MS = 30 * 60_000;

/** Consecutive 5xx write failures, and when writes may resume, per collection. */
const writeFailures = new Map<string, { count: number; pausedUntil: number }>();

/** Throws instead of fetching while a collection's writes are paused. */
function assertWritable(collection: string): void {
  const state = writeFailures.get(collection);
  if (state && Date.now() < state.pausedUntil) {
    throw new ToolRecordSyncError(
      "Syncing this tool to your account is paused after repeated server errors; it will retry shortly.",
      503,
    );
  }
}

/** Records a write's outcome for {@link assertWritable}. */
function noteWriteResult(collection: string, status: number): void {
  if (status < 500) {
    writeFailures.delete(collection);
    return;
  }
  const count = (writeFailures.get(collection)?.count ?? 0) + 1;
  const over = count - WRITE_FAILURES_BEFORE_BACKOFF;
  const pausedUntil =
    over < 0 ? 0 : Date.now() + Math.min(MAX_WRITE_BACKOFF_MS, WRITE_BACKOFF_MS * 2 ** over);
  writeFailures.set(collection, { count, pausedUntil });
}

/**
 * Most bytes of write bodies in flight with `keepalive` at once. Browsers
 * refuse a keepalive request that takes a page past 64 KiB of them; half
 * leaves room for the page's other savers.
 */
const MAX_KEEPALIVE_BYTES = 32_000;

/** Bytes of keepalive write bodies now in flight. */
let keepaliveBytes = 0;

/**
 * Sends one write request, honouring and updating the collection's pause.
 *
 * `keepalive` lets it finish after the page closes, which is when the watcher
 * sends the last edits. A body too big for that goes as an ordinary request.
 */
async function write(
  collection: string,
  url: string,
  init: Omit<RequestInit, "body"> & { body?: string },
): Promise<Response> {
  assertWritable(collection);
  const bytes = init.body === undefined ? 0 : new TextEncoder().encode(init.body).length;
  const keepalive = keepaliveBytes + bytes <= MAX_KEEPALIVE_BYTES;
  if (keepalive) keepaliveBytes += bytes;
  try {
    // A network failure throws past this untouched: no answer from the server
    // says nothing about whether the route works, so it does not count.
    const res = await fetch(url, keepalive ? { ...init, keepalive } : init);
    noteWriteResult(collection, res.status);
    return res;
  } finally {
    if (keepalive) keepaliveBytes -= bytes;
  }
}

/** Clears every collection's write pause. Exported for tests. */
export function resetToolRecordWriteBackoff(): void {
  writeFailures.clear();
}

async function syncError(res: Response, fallback: string): Promise<ToolRecordSyncError> {
  let message = fallback;
  try {
    const payload = (await res.json()) as { error?: string };
    if (payload?.error) message = payload.error;
  } catch {
    // An error response with no JSON body keeps the fallback message.
  }
  return new ToolRecordSyncError(message, res.status);
}

/**
 * Lists every record the current user's account holds for one collection,
 * oldest first.
 *
 * @param collection - A key from `TOOL_RECORD_COLLECTIONS`.
 * @param base - Endpoint override, for tests.
 * @returns The records, or `null` when signed out (a `401` response).
 */
export async function listToolRecords(
  collection: string,
  base = BASE_ENDPOINT,
): Promise<unknown[] | null> {
  const res = await fetch(collectionEndpoint(collection, base));
  if (res.status === 401) return null;
  if (!res.ok) {
    throw await syncError(res, "Failed to load your synced tool data.");
  }
  const payload = (await res.json()) as unknown;
  return Array.isArray(payload) ? payload : [];
}

/**
 * What the bulk read of every collection came back with.
 *
 * - `ok` — the records, by collection key.
 * - `signed-out` — a `401`; there is no account to merge with.
 * - `unavailable` — a `5xx`, or the request never landed. The server (in
 *   practice D1, or the session lookup in front of it) is failing, so a caller
 *   must not answer it with one GET per collection: that turns one failed
 *   request into dozens more against the same struggling database, which is
 *   the wall of `503`s a signed-in page load showed during a D1 incident.
 * - `unsupported` — anything else (a `404` from a deploy without the bulk
 *   route, a body that isn't an object of arrays); reconciling collection by
 *   collection is still the right fallback.
 */
export type ToolRecordBulkResult =
  | { status: "ok"; records: Record<string, unknown[]> }
  | { status: "signed-out" }
  | { status: "unavailable"; httpStatus: number }
  | { status: "unsupported" };

/**
 * Reads every collection the current user has records under, in one request,
 * and says how it went — see {@link ToolRecordBulkResult}. Never throws.
 *
 * @param base - Endpoint override, for tests.
 */
export async function fetchAllToolRecords(base = BASE_ENDPOINT): Promise<ToolRecordBulkResult> {
  let res: Response;
  try {
    res = await fetch(base);
  } catch {
    return { status: "unavailable", httpStatus: 0 };
  }
  if (res.status === 401) return { status: "signed-out" };
  if (res.status >= 500) return { status: "unavailable", httpStatus: res.status };
  if (!res.ok) return { status: "unsupported" };

  let payload: unknown;
  try {
    payload = await res.json();
  } catch {
    return { status: "unsupported" };
  }
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    return { status: "unsupported" };
  }

  const records: Record<string, unknown[]> = {};
  for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
    if (Array.isArray(value)) records[key] = value;
  }
  return { status: "ok", records };
}

/**
 * Lists every collection the current user has records under, in one request —
 * what a sign-in uses instead of a GET per collection.
 *
 * Resolves to `null` on a `401`, and on any other failure, so a failed
 * request is never mistaken for an empty account. That distinction matters:
 * an empty account means "adopt nothing", while a failed fetch must not be
 * allowed to look like one. {@link fetchAllToolRecords} says *which* failure.
 *
 * @param base - Endpoint override, for tests.
 * @returns Records by collection key, or `null` when the request didn't land.
 */
export async function listAllToolRecords(
  base = BASE_ENDPOINT,
): Promise<Record<string, unknown[]> | null> {
  const result = await fetchAllToolRecords(base);
  return result.status === "ok" ? result.records : null;
}

/**
 * Upserts one record into the current user's account, keyed by its id within
 * the collection. Throws on failure, `401` included.
 *
 * @param collection - A key from `TOOL_RECORD_COLLECTIONS`.
 * @param recordId - The record's id, as `toolRecordId` reads it.
 * @param record - The record to store.
 * @param base - Endpoint override, for tests.
 */
export async function saveToolRecordToAccount(
  collection: string,
  recordId: string,
  record: unknown,
  base = BASE_ENDPOINT,
): Promise<void> {
  const res = await write(
    collection,
    `${collectionEndpoint(collection, base)}/${encodeURIComponent(recordId)}`,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ record }),
    },
  );
  if (!res.ok) {
    throw await syncError(res, "Failed to sync this to your account.");
  }
}

/**
 * Upserts many records at once — what a first sign-in uses to push a browser's
 * existing store up, rather than one request per record. Throws on failure.
 *
 * @param collection - A key from `TOOL_RECORD_COLLECTIONS`.
 * @param records - The records to store.
 * @param base - Endpoint override, for tests.
 */
export async function saveToolRecordsToAccount(
  collection: string,
  records: readonly unknown[],
  base = BASE_ENDPOINT,
): Promise<void> {
  if (records.length === 0) return;
  const res = await write(collection, collectionEndpoint(collection, base), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ records }),
  });
  if (!res.ok) {
    throw await syncError(res, "Failed to sync this tool's data to your account.");
  }
}

/**
 * Removes one synced record from the current user's account. Throws on
 * failure, `401` included.
 *
 * @param collection - A key from `TOOL_RECORD_COLLECTIONS`.
 * @param recordId - The record's id.
 * @param base - Endpoint override, for tests.
 */
export async function deleteToolRecordFromAccount(
  collection: string,
  recordId: string,
  base = BASE_ENDPOINT,
): Promise<void> {
  const res = await write(
    collection,
    `${collectionEndpoint(collection, base)}/${encodeURIComponent(recordId)}`,
    { method: "DELETE" },
  );
  if (!res.ok) {
    throw await syncError(res, "Failed to remove this from your account.");
  }
}

/**
 * Removes every one of the current user's synced records for a collection —
 * what a tool's own "clear history" action mirrors. Throws on failure.
 *
 * @param collection - A key from `TOOL_RECORD_COLLECTIONS`.
 * @param base - Endpoint override, for tests.
 */
export async function clearToolRecordsInAccount(
  collection: string,
  base = BASE_ENDPOINT,
): Promise<void> {
  const res = await write(collection, collectionEndpoint(collection, base), { method: "DELETE" });
  if (!res.ok) {
    throw await syncError(res, "Failed to clear this tool's synced data.");
  }
}
