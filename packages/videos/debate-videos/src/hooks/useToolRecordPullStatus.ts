/**
 * @fileoverview Reads whether the shared tool-record sync has pulled the
 * collections My Playlists' `?playlist=` link can name — the user's own
 * playlists and followed channels — from the account yet. Feeds
 * `usePlaylistFromQuery`, which waits while the pull is pending and only then
 * says a linked playlist isn't here.
 *
 * Outside the app shell (no sync provider mounted) this reads `"unchecked"`.
 *
 * A copy of `@debate-ai/round`'s `hooks/useToolRecordPullStatus.ts`, widened to
 * several collections: packages don't import each other's hooks, so each keeps
 * its own.
 *
 * @module hooks/useToolRecordPullStatus
 */

"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  getToolRecordPullStatus,
  subscribeToolRecordPull,
  type ToolRecordPullStatus,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-pull-state";

/**
 * Folds several collections' statuses into one: `"pending"` while any is,
 * `"checked"` only when every one was read from the account, else `"unchecked"`.
 *
 * @param statuses - One status per collection.
 */
export function combineToolRecordPullStatuses(statuses: readonly ToolRecordPullStatus[]): ToolRecordPullStatus {
  if (statuses.includes("pending")) return "pending";
  return statuses.length > 0 && statuses.every((status) => status === "checked") ? "checked" : "unchecked";
}

/**
 * @param collectionKeys - Keys from `TOOL_RECORD_COLLECTIONS`, joined by {@link combineToolRecordPullStatuses}.
 * @returns `"pending"` while the pull hasn't reached one of them, else `"checked"` / `"unchecked"`.
 */
export function useToolRecordPullStatus(...collectionKeys: string[]): ToolRecordPullStatus {
  const joined = collectionKeys.join("\u0000");
  const read = useCallback(
    () => combineToolRecordPullStatuses(joined.split("\u0000").map((key) => getToolRecordPullStatus(key))),
    [joined],
  );
  return useSyncExternalStore(subscribeToolRecordPull, read, read);
}
