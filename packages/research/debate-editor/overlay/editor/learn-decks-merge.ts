/**
 * @fileoverview Decides how this browser's custom decks and the account's
 * combine on a page load. Pure: `learn-decks-sync.ts` gathers the inputs and
 * carries out the plan.
 *
 * A deck has no edit time, so "the copy edited last wins"
 * (`account-record-merge.ts`) can't apply. Instead this compares three copies:
 * the deck here, the account's, and the copy the account was last known to
 * hold (`learn-deck-account-copies.ts`). What differs between that copy and
 * the one here was changed here and never confirmed, so it is applied to the
 * account's deck as the same add/remove/rename ops a live edit sends.
 * Everything else comes from the account, so changes made on two devices both
 * survive.
 *
 * @module editor/learn-decks-merge
 */

import { applyLearnDeckOp, type LearnDeckOp } from './learn-deck-op.js';
import type { CustomDeck } from './learn-store.js';

export interface LearnDeckMergeInput {
  /** This browser's decks now. */
  local: readonly CustomDeck[];
  /** The account's decks. */
  remote: readonly CustomDeck[];
  /**
   * The copy of each deck the account was last known to hold, by `deckId`.
   * `null` when the answer didn't name its account: the list may be
   * incomplete, so nothing counts as deleted and no deck both sides hold is
   * changed.
   */
  copies: ReadonlyMap<string, CustomDeck> | null;
  /** Ids this browser held when the account was asked; one gone since was deleted here meanwhile. */
  heldAtStart: ReadonlySet<string>;
  /** Decks deleted here that this account hasn't confirmed. */
  pendingDeletes: ReadonlySet<string>;
}

export interface LearnDeckMergePlan {
  /** Decks to store here as given: new to this browser, or changed in the account. */
  adopt: CustomDeck[];
  /** Ids deleted on another device, to delete here. */
  drop: string[];
  /** Decks the account lacks, to save there whole. */
  push: CustomDeck[];
  /** Changes made here that the account's copy of a deck lacks. */
  edits: { deck: CustomDeck; ops: LearnDeckOp[] }[];
  /** Ids whose delete has to be sent again. */
  resendDeletes: string[];
  /** Pending deletes with nothing left to send. */
  settledDeletes: string[];
}

/** Whether two copies have the same name and cards, in any order. */
export function sameDeck(a: CustomDeck, b: CustomDeck): boolean {
  return a.name === b.name && deckOps(a, b).length === 0;
}

/** The ops that turn `from` into `to`. */
export function deckOps(from: CustomDeck, to: CustomDeck): LearnDeckOp[] {
  const before = new Set(from.cardIds);
  const after = new Set(to.cardIds);
  return [
    ...to.cardIds.filter((id) => !before.has(id)).map((id) => ({ addCardId: id })),
    ...from.cardIds.filter((id) => !after.has(id)).map((id) => ({ removeCardId: id })),
    ...(from.name === to.name ? [] : [{ rename: to.name }]),
  ];
}

/** Plans one merge. See the module doc for the rules. */
export function planLearnDeckMerge(input: LearnDeckMergeInput): LearnDeckMergePlan {
  const { local, remote, copies, heldAtStart, pendingDeletes } = input;
  const plan: LearnDeckMergePlan = { adopt: [], drop: [], push: [], edits: [], resendDeletes: [], settledDeletes: [] };
  const remoteById = new Map(remote.map((deck) => [deck.deckId, deck]));
  const localIds = new Set(local.map((deck) => deck.deckId));

  for (const deck of local) {
    const account = remoteById.get(deck.deckId);
    const copy = copies?.get(deck.deckId);
    if (!account) {
      if (copy && sameDeck(copy, deck)) plan.drop.push(deck.deckId);
      else plan.push.push(deck);
      continue;
    }
    if (!copies) continue;
    // Without a last-known copy there is no telling a card removed on one side
    // from one added on the other, so every card is kept.
    const changedHere = copy ? deckOps(copy, deck) : deckOps(account, deck).filter((op) => op.addCardId !== undefined);
    const ops = changedHere.filter((op) => applyLearnDeckOp(account, op) !== account);
    const merged = ops.reduce(applyLearnDeckOp, account);
    if (!sameDeck(merged, deck)) plan.adopt.push(merged);
    if (ops.length > 0) plan.edits.push({ deck: merged, ops });
  }

  for (const id of pendingDeletes) {
    const account = remoteById.get(id);
    const copy = copies?.get(id);
    // Already gone from the account, or edited on another device since this
    // browser last knew it: the delete no longer applies.
    const editedElsewhere = account && copy && !sameDeck(copy, account);
    if (localIds.has(id) || !account || editedElsewhere) plan.settledDeletes.push(id);
    else plan.resendDeletes.push(id);
  }

  const resending = new Set(plan.resendDeletes);
  const settled = new Set(plan.settledDeletes);
  for (const account of remoteById.values()) {
    const id = account.deckId;
    if (localIds.has(id) || resending.has(id)) continue;
    if (heldAtStart.has(id) && !settled.has(id)) continue;
    plan.adopt.push(account);
  }
  return plan;
}
