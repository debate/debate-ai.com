/**
 * @fileoverview Decides how this browser's quick cards and the account's copy
 * combine on a page load. Pure: `quick-cards-store.ts` gathers the inputs and
 * carries out the plan.
 *
 * A card both sides hold goes to whichever copy was edited last (`updatedAt`),
 * the same rule `PUT /api/quick-cards/[cardId]` enforces. A card only one side
 * holds is copied to the other, unless it is missing because it was deleted.
 *
 * @module editor/quick-cards-merge
 */

import type { QuickCard } from './quick-cards-store.js';

export interface QuickCardMergeInput {
  /** This browser's library now. */
  local: QuickCard[];
  /** The account's library. */
  remote: readonly QuickCard[];
  /** Ids this browser held when the account was asked; one gone since was deleted here meanwhile. */
  heldAtStart: ReadonlySet<string>;
  /** Cards deleted here that this account hasn't confirmed: id → when (epoch ms, if known). */
  pendingDeletes: ReadonlyMap<string, number | undefined>;
  /** Ids deleted on another device since the last merge. */
  deletedElsewhere: ReadonlySet<string>;
}

export interface QuickCardMergePlan {
  /** The merged library; the same array as `local` when nothing changes here. */
  cards: QuickCard[];
  /** Cards the account lacks, or holds an older copy of. */
  push: QuickCard[];
  /** Ids whose delete has to be sent again. */
  resendDeletes: string[];
  /** Pending deletes with nothing left to send. */
  settledDeletes: string[];
}

/** Plans one merge. See the module doc for the rules. */
export function planQuickCardMerge(input: QuickCardMergeInput): QuickCardMergePlan {
  const { local, remote, heldAtStart, pendingDeletes, deletedElsewhere } = input;
  const remoteById = new Map(remote.map((card) => [card.id, card]));
  const localIds = new Set(local.map((card) => card.id));

  const push: QuickCard[] = [];
  const cards: QuickCard[] = [];
  let changed = false;
  for (const card of local) {
    const account = remoteById.get(card.id);
    if (!account && deletedElsewhere.has(card.id)) {
      changed = true;
    } else if (account && account.updatedAt > card.updatedAt) {
      cards.push(account);
      changed = true;
    } else {
      cards.push(card);
      if (!account || card.updatedAt > account.updatedAt) push.push(card);
    }
  }

  const resendDeletes: string[] = [];
  const settledDeletes: string[] = [];
  for (const [id, deletedAt] of pendingDeletes) {
    const account = remoteById.get(id);
    // Held here again (re-imported), already gone from the account, or edited
    // on another device after it was deleted here: the delete no longer applies.
    const editedSince = account && deletedAt !== undefined && account.updatedAt > deletedAt;
    if (localIds.has(id) || !account || editedSince) settledDeletes.push(id);
    else resendDeletes.push(id);
  }

  const resending = new Set(resendDeletes);
  const settled = new Set(settledDeletes);
  for (const account of remoteById.values()) {
    if (localIds.has(account.id) || resending.has(account.id)) continue;
    if (heldAtStart.has(account.id) && !settled.has(account.id)) continue;
    cards.push(account);
    changed = true;
  }

  return { cards: changed ? cards : local, push, resendDeletes, settledDeletes };
}
