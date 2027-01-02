"use client"

/**
 * @fileoverview Account-synced Daily Best Card comment threads — the "🕵️
 * Daily Best Card Challenge" bullet's "a comment thread on each day's
 * winner" follow-up under Research Crowdsourcing Organizer Features in
 * TODO.md.
 *
 * Local-first, mirroring `debate-round`'s `hooks/useJudgeDecisions.ts`:
 * `DailyBestCardPanel` (the sole consumer of `state/dailyBestCardComments.ts`)
 * keeps reading/writing `localStorage` through this hook, which stays fully
 * usable signed out. On mount, a one-time account merge (deduped across
 * instances via a module-level `remoteMergePromise`) reconciles local and
 * remote comments — merged by each comment's own `id` (not `dayKey`, since
 * many comments share a day): a remote comment with no local counterpart is
 * adopted locally (`adoptDailyBestCardComment`), and a local-only comment
 * (posted offline, or whose save failed) is best-effort pushed up. Neither
 * direction ever overwrites an `id` both sides already have — a comment is
 * posted once and never edited afterward.
 *
 * A deleted comment's id waits in `accountDeletes` (persisted in
 * `localStorage`) until the account confirms its `DELETE`. The merge leaves it
 * out and sends the delete again, so a delete made while the merge is in
 * flight, or one whose request failed, isn't undone by this or a later page
 * load. Each waiting delete belongs to the account it was made on.
 *
 * A comment deleted on another device, or in Settings, is dropped here instead
 * of being pushed back up: `accountBaseline` remembers which ids the account
 * held at this browser's last merge, so one it held then and lacks now was
 * deleted elsewhere, while one it never held is still pushed.
 *
 * @module hooks/useDailyBestCardComments
 */

import { useCallback, useEffect, useState } from "react"
import {
  createAccountDeleteQueue,
  type AccountDeleteFailures,
} from "@debate-ai/research-evidence/src/account-sync/account-delete-queue"
import { createSyncedHistoryBaseline } from "@debate-ai/research-evidence/src/account-sync/synced-history-baseline"
import { lastSyncedAccountId } from "@debate-ai/research-evidence/src/account-sync/synced-id-baseline"
import {
  adoptDailyBestCardComment,
  deleteDailyBestCardComment,
  isValidDailyBestCardComment,
  listAllDailyBestCardComments,
  listDailyBestCardComments,
  postDailyBestCardComment,
  type DailyBestCardComment,
} from "../state/dailyBestCardComments"
import {
  deleteSavedDailyBestCardCommentFromAccount,
  loadSavedDailyBestCardComments,
  saveDailyBestCardCommentToAccount,
} from "../lib/daily-best-card-comments-client"

/** `localStorage` key for the deleted comments the account hasn't confirmed removing yet. */
export const PENDING_DAILY_BEST_CARD_COMMENT_DELETES_KEY = "dailyBestCardComments:pendingAccountDeletes";

// Module-level (not per-hook-instance) so multiple mounts of this hook in
// one page load share one account fetch and one "is this browser signed
// in" flag, rather than each firing its own GET on mount.
let remoteAvailable = false;
let remoteMergePromise: Promise<boolean> | null = null;
const accountDeletes = createAccountDeleteQueue(
  PENDING_DAILY_BEST_CARD_COMMENT_DELETES_KEY,
  (id) => deleteSavedDailyBestCardCommentFromAccount(id),
  lastSyncedAccountId,
);
// Retrying deletes after a failed account load loads it again.
accountDeletes.onReload(() => {
  remoteMergePromise = null;
});
/** Which comments the account is known to hold, so the merge can spot ones deleted on another device. */
const accountBaseline = createSyncedHistoryBaseline("dailyBestCardComments");
/** Comments deleted on this page, so a save that was already under way can be undone. */
const deletedHere = new Set<string>();

/** Saves one comment to the account, best-effort: it is already saved locally, and a later merge pushes it again. */
function sendToAccount(comment: DailyBestCardComment): void {
  saveDailyBestCardCommentToAccount(comment).then(
    () => {
      // Deleted while it was being saved: the delete may have got there first.
      if (deletedHere.has(comment.id)) accountDeletes.request([comment.id]);
      else accountBaseline.saved(comment.id);
    },
    () => {},
  );
}

/** Merges the account's synced comments into local storage once per page load. Resolves to whether local storage changed. */
function ensureRemoteMerged(): Promise<boolean> {
  if (!remoteMergePromise) {
    const merge = accountBaseline.startMerge();
    remoteMergePromise = loadSavedDailyBestCardComments()
      .then((answer) => {
        if (answer === null) {
          accountDeletes.markSignedOut();
          return false;
        }
        const { comments: accountComments, accountId } = answer;
        remoteAvailable = true;

        const readable = accountComments.filter(isValidDailyBestCardComment);
        // One deleted here is never adopted back; it is deleted from the account instead.
        const remoteComments = accountDeletes.applyToMerge(readable, (comment) => comment.id, { accountId });
        const remoteIds = new Set(remoteComments.map((comment) => comment.id));

        const held = listAllDailyBestCardComments();
        // Every id the account lists, readable or not: one it holds in a bad copy wasn't deleted.
        const dropped = merge.settle(
          accountId,
          held.map((comment) => comment.id),
          accountComments.map((comment) => comment?.id).filter((id) => typeof id === "string"),
        );
        // Still here though this account is deleting it: adopted from another account that
        // used this browser. Pushing it back up would undo the delete.
        if (accountId) {
          for (const { id } of readable) if (!remoteIds.has(id)) dropped.add(id);
        }

        const localIds = new Set(held.map((comment) => comment.id));
        let changed = false;
        for (const id of dropped) {
          if (!localIds.has(id)) continue;
          deleteDailyBestCardComment(id);
          changed = true;
        }
        for (const remote of remoteComments) {
          if (localIds.has(remote.id)) continue;
          adoptDailyBestCardComment(remote);
          changed = true;
        }
        for (const local of held) {
          if (!remoteIds.has(local.id) && !dropped.has(local.id)) sendToAccount(local);
        }
        return changed;
      })
      .catch(() => {
        accountDeletes.markLoadFailed();
        return false;
      });
  }
  return remoteMergePromise;
}

export interface UseDailyBestCardCommentsResult {
  /** `null` until the initial local read (and, if signed in, account merge) completes. */
  comments: DailyBestCardComment[] | null;
  /** Whether this browser is signed in and syncing comments to the account. */
  synced: boolean;
  /** One day's comment thread, oldest first — derived from `comments`, `[]` while still loading. */
  commentsForDay: (dayKey: string) => DailyBestCardComment[];
  postComment: (dayKey: string, authorId: string, text: string) => void;
  deleteComment: (id: string) => void;
  /** Re-reads the local store — for cross-tab `storage`-event refreshes, where another tab already wrote the change. */
  refreshComments: () => void;
  /** Deletes the account hasn't taken, for `AccountDeleteFailuresNotice`. */
  deleteFailures: AccountDeleteFailures;
}

/**
 * Binds the current user's Daily Best Card comment threads: local-first
 * state (`state/dailyBestCardComments.ts`), merged with and best-effort
 * synced to the account when signed in.
 */
export function useDailyBestCardComments(): UseDailyBestCardCommentsResult {
  const [comments, setComments] = useState<DailyBestCardComment[] | null>(null);
  const [synced, setSynced] = useState(false);

  useEffect(() => {
    setComments(listAllDailyBestCardComments());
    const mergeAccount = () => {
      ensureRemoteMerged().then((changed) => {
        setSynced(remoteAvailable);
        if (changed) setComments(listAllDailyBestCardComments());
      });
    };
    mergeAccount();
    return accountDeletes.onReload(mergeAccount);
  }, []);

  const postComment = useCallback((dayKey: string, authorId: string, text: string) => {
    const comment = postDailyBestCardComment({ dayKey, authorId, text });
    setComments(listAllDailyBestCardComments());
    // Posted before the merge, it is pushed by the merge instead.
    if (remoteAvailable) sendToAccount(comment);
  }, []);

  const deleteComment = useCallback((id: string) => {
    deletedHere.add(id);
    deleteDailyBestCardComment(id);
    setComments(listAllDailyBestCardComments());
    accountDeletes.request([id]);
  }, []);

  const commentsForDay = useCallback(
    (dayKey: string) => (comments ? listDailyBestCardComments(dayKey) : []),
    [comments],
  );

  const refreshComments = useCallback(() => {
    setComments(listAllDailyBestCardComments());
  }, []);

  return {
    comments,
    synced,
    commentsForDay,
    postComment,
    deleteComment,
    refreshComments,
    deleteFailures: accountDeletes.failures,
  };
}
