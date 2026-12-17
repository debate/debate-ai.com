/**
 * @fileoverview Whether the shared tool-record sync has pulled a collection
 * from the account yet — the "first pull finished" signal a panel's deep link
 * needs before it can say an item isn't here.
 *
 * `useToolRecordSync` (in `debate-webview`) reconciles every collection in
 * `TOOL_RECORD_COLLECTIONS` once per tab, one after another. A panel opened
 * from a `?<param>=<id>` link — the outcome charts, the speech summaries —
 * reads its store straight from `localStorage`, so without this it cannot tell
 * "this record isn't on this device *yet*" from "this record isn't anywhere",
 * and shows its "not here" note for an item that lands a second later.
 *
 * This module is the small external store between the two: the sync reports
 * each collection as it is pulled, and a panel reads
 * {@link getToolRecordPullStatus} (subscribing with
 * {@link subscribeToolRecordPull}, e.g. through `useSyncExternalStore`).
 *
 * Nobody pulling — signed out, or a page with no sync provider mounted — reads
 * as `"unchecked"`, never `"pending"`, so a panel used outside the app shell
 * behaves exactly as it did before this signal existed. Once a tab's first pull
 * has finished, a later re-sync (the tab coming back after the merge TTL)
 * keeps that answer rather than flipping a settled note back to "looking…".
 *
 * Pure module state, no React: the sync and the panels live in different
 * packages, and `debate-search-evidence` is the one both already import.
 *
 * @module account-sync/tool-record-pull-state
 */

/**
 * Where one collection's account pull stands, from a panel's point of view.
 *
 * - `"pending"` — a pull is under way and has not reached this collection yet.
 * - `"checked"` — the account was read for this collection.
 * - `"unchecked"` — there is no account to read (signed out, no sync running),
 *   or reading it failed.
 */
export type ToolRecordPullStatus = "pending" | "checked" | "unchecked";

type Phase = "idle" | "pulling" | "done";

let phase: Phase = "idle";
/** Per-collection outcome of the latest pull that reached it: `true` when the account was read. */
const pulled = new Map<string, boolean>();
/** What a collection with no entry of its own reads as once the pull is done. */
let doneDefault = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // One misbehaving subscriber must not stop the others hearing about it.
    }
  }
}

/**
 * A pull is about to start (or the session is still loading and one may).
 * Collections not yet reported read as `"pending"` — unless this tab already
 * finished a pull, whose answers stand until the next {@link resetToolRecordPull}.
 */
export function beginToolRecordPull(): void {
  if (phase !== "idle") return;
  phase = "pulling";
  notify();
}

/**
 * One collection has been pulled.
 *
 * @param collectionKey - A key from `TOOL_RECORD_COLLECTIONS`.
 * @param checked - Whether the account was actually read (`hydrateToolRecords`' `synced`).
 */
export function markToolRecordCollectionPulled(collectionKey: string, checked: boolean): void {
  if (pulled.get(collectionKey) === checked) return;
  pulled.set(collectionKey, checked);
  notify();
}

/**
 * The pull is over. Every collection it did not report reads as `checked`
 * (e.g. another document in this tab reconciled moments ago) or not.
 *
 * @param checked - What an unreported collection reads as.
 */
export function finishToolRecordPull(checked: boolean): void {
  if (phase === "done" && doneDefault === checked) return;
  phase = "done";
  doneDefault = checked;
  notify();
}

/** Back to "nobody is pulling": a sign-out, or the sync provider unmounting. */
export function resetToolRecordPull(): void {
  if (phase === "idle" && pulled.size === 0) return;
  phase = "idle";
  pulled.clear();
  doneDefault = false;
  notify();
}

/**
 * Where a collection's pull stands.
 *
 * @param collectionKey - A key from `TOOL_RECORD_COLLECTIONS`.
 */
export function getToolRecordPullStatus(collectionKey: string): ToolRecordPullStatus {
  const own = pulled.get(collectionKey);
  if (own !== undefined) return own ? "checked" : "unchecked";
  if (phase === "pulling") return "pending";
  if (phase === "done") return doneDefault ? "checked" : "unchecked";
  return "unchecked";
}

/**
 * Calls `listener` whenever any collection's status may have changed.
 *
 * @returns Unsubscribe.
 */
export function subscribeToolRecordPull(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
