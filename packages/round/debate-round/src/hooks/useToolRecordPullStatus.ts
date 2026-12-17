/**
 * @fileoverview Reads whether the shared tool-record sync has pulled one
 * collection from the account yet, for a panel whose store has no account
 * merge of its own (it is synced by `debate-search-evidence`'s
 * `account-sync` catalog instead) — here the saved pre-round briefings.
 * Feeds `useLinkedItem`'s `settled` argument and picks the wording of the
 * panel's "not here" note.
 *
 * Outside the app shell (no sync provider mounted) this reads `"unchecked"`,
 * so a panel there behaves as it did before the signal existed.
 *
 * A copy of `@debate-ai/practice-rounds`' `hooks/useToolRecordPullStatus.ts`:
 * packages don't import each other's hooks, so each keeps its own.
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
 * @param collectionKey - A key from `TOOL_RECORD_COLLECTIONS` (e.g. `"preRoundBriefings"`).
 * @returns `"pending"` while the pull hasn't reached it, else `"checked"` / `"unchecked"`.
 */
export function useToolRecordPullStatus(collectionKey: string): ToolRecordPullStatus {
  const read = useCallback(() => getToolRecordPullStatus(collectionKey), [collectionKey]);
  return useSyncExternalStore(subscribeToolRecordPull, read, read);
}
