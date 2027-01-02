/**
 * @fileoverview Remembers, in `localStorage`, the copy of each custom deck the
 * account was last known to hold, so a page load's merge can tell a change made
 * here from one made on another device (`learn-decks-merge.ts`).
 *
 * The copies belong to one account. Merging with another account replaces them,
 * so nobody's decks are judged by what someone else's account held. Unreadable
 * or blocked storage reads as "no copies", and the merge then keeps everything.
 *
 * @module editor/learn-deck-account-copies
 */

import { isValidLearnDeckRecord, type CustomDeck } from './learn-store.js';

/** Sync bookkeeping, so it is not itself synced. (Double-quoted for the `storage-key-coverage` scan.) */
export const LEARN_DECK_COPIES_KEY = "learnDecks:accountCopies";

export interface LearnDeckCopies {
  accountId: string;
  decks: Map<string, CustomDeck>;
}

/** The stored copies and whose account they are from, or `null` when there are none. */
export function readLearnDeckCopies(): LearnDeckCopies | null {
  try {
    const stored = JSON.parse(localStorage.getItem(LEARN_DECK_COPIES_KEY) ?? 'null') as {
      accountId?: unknown;
      decks?: unknown;
    } | null;
    if (typeof stored?.accountId !== 'string' || !stored.accountId || !Array.isArray(stored.decks)) return null;
    const decks = stored.decks.filter(isValidLearnDeckRecord);
    return { accountId: stored.accountId, decks: new Map(decks.map((deck) => [deck.deckId, deck])) };
  } catch {
    return null;
  }
}

/** Replaces the stored copies. */
export function writeLearnDeckCopies({ accountId, decks }: LearnDeckCopies): void {
  try {
    localStorage.setItem(LEARN_DECK_COPIES_KEY, JSON.stringify({ accountId, decks: [...decks.values()] }));
  } catch {
    // Full or blocked storage. Older copies only make the next merge send a
    // change the account already has.
  }
}

/** Changes `accountId`'s stored copies; does nothing when another account's are stored. */
export function updateLearnDeckCopies(accountId: string, change: (decks: Map<string, CustomDeck>) => void): void {
  const stored = readLearnDeckCopies();
  if (stored?.accountId !== accountId) return;
  change(stored.decks);
  writeLearnDeckCopies(stored);
}
