/**
 * @fileoverview Deep links to one saved flashcard deck.
 *
 * Settings → More saved work → **Flashcard decks** → **Manage** (in
 * `apps/debate-ai.com`, `lib/saved-data/saved-sql-tool-items.ts`) lists each
 * row of the user's `saved_learn_decks` table. A row links to
 * `/reason-editor?flashcardDeck=<id>` — the row's `client_id`, which is the
 * deck's own `deckId` — and the editor opens its Decks overlay with that
 * deck outlined and its cards shown (`flashcard-deck-link-open.ts`).
 *
 * No imports on purpose: the app reads this module (its public subpath
 * `@debate-ai/editor/flashcard-deck-link`) on the server, without loading
 * the engine.
 *
 * @module editor/flashcard-deck-link
 */

/** The page that holds the flashcard decks. */
export const FLASHCARD_DECKS_PAGE_HREF = '/reason-editor';

/** Query parameter naming the deck a link opens. */
export const FLASHCARD_DECK_LINK_PARAM = 'flashcardDeck';

/** `/reason-editor?flashcardDeck=<id>`, or the plain page for a blank id. */
export function buildFlashcardDeckOpenHref(id: string | null | undefined): string {
  const trimmed = id?.trim();
  if (!trimmed) return FLASHCARD_DECKS_PAGE_HREF;
  return `${FLASHCARD_DECKS_PAGE_HREF}?${FLASHCARD_DECK_LINK_PARAM}=${encodeURIComponent(trimmed)}`;
}

/** The deck id a query string links to, or `null` when it names none (or only a blank one). */
export function readLinkedFlashcardDeckId(search: string | null | undefined): string | null {
  if (!search) return null;
  const value = new URLSearchParams(search).get(FLASHCARD_DECK_LINK_PARAM);
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * `search` with the `?flashcardDeck=` parameter dropped (keeping every other
 * parameter, such as the `?doc=` the REASON editor names its file with), so
 * a reload doesn't reopen the overlay. `null` when the parameter isn't there.
 */
export function searchWithoutFlashcardDeckLink(search: string | null | undefined): string | null {
  const params = new URLSearchParams(search ?? '');
  if (!params.has(FLASHCARD_DECK_LINK_PARAM)) return null;
  params.delete(FLASHCARD_DECK_LINK_PARAM);
  const rest = params.toString();
  return rest ? `?${rest}` : '';
}
