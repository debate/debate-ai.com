/**
 * @fileoverview Acts on a `?flashcardDeck=<id>` link (see
 * `flashcard-deck-link.ts`): once the decks have loaded and merged with the
 * account, opens the Decks overlay with that deck outlined and its cards
 * shown, or — for an id that isn't on this device — posts a notice saying
 * so. Either way the parameter is dropped from the address so a reload
 * doesn't act on it again.
 *
 * The notice says the deck may not be synced here yet, so it keeps watching
 * the Learn store (`link-late-arrival.ts`): if the deck arrives while the
 * notice is still up — a merge that finished after the wait gave up, another
 * window's change — the Decks overlay opens on it and the notice is withdrawn.
 *
 * Called once from the React shell's boot (`../react/singleton.ts`), beside
 * the quick-card link (`quick-card-link-open.ts`). The engine modules are
 * imported lazily so the shell's boot path doesn't grow, and every
 * collaborator is injectable for tests.
 *
 * @module editor/flashcard-deck-link-open
 */

import { readLinkedFlashcardDeckId, searchWithoutFlashcardDeckLink } from './flashcard-deck-link.js';
import { watchForLateArrival, type LateArrivalWatch } from './link-late-arrival.js';

/** What {@link openLinkedFlashcardDeck} did with a link. */
export type FlashcardDeckLinkOutcome = 'none' | 'opened' | 'missing';

export interface FlashcardDeckLinkDeps {
  /** Resolves once the decks have loaded and merged with the account. */
  ready: () => Promise<void>;
  /** Whether this device holds a deck with this id. */
  has: (id: string) => boolean;
  /** Opens the Decks overlay on this deck. */
  open: (id: string) => void;
  /** Tells the user the linked deck isn't on this device. */
  notify: (message: string) => void;
  /** When given, a deck that is missing at first is opened if it arrives later. */
  watch?: LateArrivalWatch;
}

/** The notice for a linked deck this device doesn't have. */
export const MISSING_FLASHCARD_DECK_MESSAGE =
  "This flashcard deck isn't on this device. It may have been deleted, or not synced here yet — open Flashcards → Decks to look for it.";

/**
 * How long {@link openFlashcardDeckFromLocation} waits for the account merge
 * before acting on what this device already has (the merge only starts once
 * the Learn store has loaded, and never settles if the engine didn't boot).
 */
export const FLASHCARD_DECK_READY_TIMEOUT_MS = 15_000;

/**
 * Opens the deck `id` once the decks are ready. A blank id does nothing; a
 * failed load counts as "not found" rather than throwing.
 */
export async function openLinkedFlashcardDeck(
  id: string | null,
  deps: FlashcardDeckLinkDeps,
): Promise<FlashcardDeckLinkOutcome> {
  const trimmed = id?.trim();
  if (!trimmed) return 'none';
  try {
    await deps.ready();
  } catch {
    // This device may still hold what loaded before the failure.
  }
  if (!deps.has(trimmed)) {
    deps.notify(MISSING_FLASHCARD_DECK_MESSAGE);
    if (deps.watch) watchForLateArrival(trimmed, deps.has, deps.open, deps.watch);
    return 'missing';
  }
  deps.open(trimmed);
  return 'opened';
}

/** `promise`, or a resolved one after `ms` — whichever comes first. */
function settleWithin(promise: Promise<void>, ms: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    promise.then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * Reads `?flashcardDeck=` from the current address and acts on it (see
 * {@link openLinkedFlashcardDeck}), then drops the parameter. A no-op
 * without the parameter or outside a browser.
 */
export async function openFlashcardDeckFromLocation(): Promise<FlashcardDeckLinkOutcome> {
  if (typeof window === 'undefined') return 'none';
  const id = readLinkedFlashcardDeckId(window.location.search);
  if (!id) return 'none';
  const [{ learnDecksSync }, { learnStore }, { openDeckManageAt }, { postNotice, hasNotice, clearNotice }] = await Promise.all([
    import('./learn-decks-sync.js'),
    import('./learn-store-host.js'),
    import('./learn-deck-manage-ui.js'),
    import('./status-notices.js'),
  ]);
  const noticeKey = `flashcard-deck-link:${id}`;
  const outcome = await openLinkedFlashcardDeck(id, {
    ready: () => settleWithin(learnDecksSync.ready(), FLASHCARD_DECK_READY_TIMEOUT_MS),
    has: (deckId) => learnStore.listDecks().some((deck) => deck.deckId === deckId),
    open: (deckId) => openDeckManageAt(deckId),
    notify: (message) =>
      postNotice({
        severity: 'info',
        title: 'Flashcard deck not found',
        body: message,
        key: noticeKey,
      }),
    watch: {
      subscribe: (fn) => learnStore.subscribe(fn),
      stillWaiting: () => hasNotice(noticeKey),
      clear: () => clearNotice(noticeKey),
    },
  });
  const rest = searchWithoutFlashcardDeckLink(window.location.search);
  if (rest !== null) {
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest}${window.location.hash}`);
  }
  return outcome;
}
