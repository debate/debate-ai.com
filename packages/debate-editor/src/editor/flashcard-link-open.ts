/**
 * @fileoverview Acts on a `?flashcard=<id>` link (see `flashcard-link.ts`):
 * once the cards have loaded and merged with the account, opens the
 * Flashcards manage overlay with that card outlined, or — for an id that
 * isn't on this device — posts a notice saying so. Either way the parameter
 * is dropped from the address so a reload doesn't act on it again.
 *
 * Called once from the React shell's boot (`../react/singleton.ts`), beside
 * the quick-card and flashcard-deck links. The engine modules are imported
 * lazily so the shell's boot path doesn't grow, and every collaborator is
 * injectable for tests.
 *
 * @module editor/flashcard-link-open
 */

import { readLinkedFlashcardId, searchWithoutFlashcardLink } from './flashcard-link.js';

/** What {@link openLinkedFlashcard} did with a link. */
export type FlashcardLinkOutcome = 'none' | 'opened' | 'missing';

export interface FlashcardLinkDeps {
  /** Resolves once the cards have loaded and merged with the account. */
  ready: () => Promise<void>;
  /** Whether this device holds a flashcard with this id. */
  has: (id: string) => boolean;
  /** Opens the Flashcards manage overlay on this card. */
  open: (id: string) => void;
  /** Tells the user the linked card isn't on this device. */
  notify: (message: string) => void;
}

/** The notice for a linked flashcard this device doesn't have. */
export const MISSING_FLASHCARD_MESSAGE =
  "This flashcard isn't on this device. It may have been deleted, or not synced here yet — open Flashcards to look for it.";

/**
 * How long {@link openFlashcardFromLocation} waits for the account merge
 * before acting on what this device already has (the merge only starts once
 * the Learn store has loaded, and never settles if the engine didn't boot).
 */
export const FLASHCARD_READY_TIMEOUT_MS = 15_000;

/**
 * Opens the flashcard `id` once the cards are ready. A blank id does
 * nothing; a failed load counts as "not found" rather than throwing.
 */
export async function openLinkedFlashcard(id: string | null, deps: FlashcardLinkDeps): Promise<FlashcardLinkOutcome> {
  const trimmed = id?.trim();
  if (!trimmed) return 'none';
  try {
    await deps.ready();
  } catch {
    // This device may still hold what loaded before the failure.
  }
  if (!deps.has(trimmed)) {
    deps.notify(MISSING_FLASHCARD_MESSAGE);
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
 * Reads `?flashcard=` from the current address and acts on it (see
 * {@link openLinkedFlashcard}), then drops the parameter. A no-op without
 * the parameter or outside a browser.
 */
export async function openFlashcardFromLocation(): Promise<FlashcardLinkOutcome> {
  if (typeof window === 'undefined') return 'none';
  const id = readLinkedFlashcardId(window.location.search);
  if (!id) return 'none';
  const [{ learnCardsSync }, { learnStore }, { openLearnManageAt }, { postNotice }] = await Promise.all([
    import('./learn-cards-sync.js'),
    import('./learn-store-host.js'),
    import('./learn-manage-ui.js'),
    import('./status-notices.js'),
  ]);
  const outcome = await openLinkedFlashcard(id, {
    ready: () => settleWithin(learnCardsSync.ready(), FLASHCARD_READY_TIMEOUT_MS),
    has: (cardId) => learnStore.getCard(cardId) !== undefined,
    open: (cardId) => openLearnManageAt(cardId),
    notify: (message) =>
      postNotice({
        severity: 'info',
        title: 'Flashcard not found',
        body: message,
        key: `flashcard-link:${id}`,
      }),
  });
  const rest = searchWithoutFlashcardLink(window.location.search);
  if (rest !== null) {
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest}${window.location.hash}`);
  }
  return outcome;
}
