/**
 * @fileoverview Deep links to one saved flashcard.
 *
 * Settings → More saved work → **Flashcards** → **Manage** (in
 * `apps/debate-ai.com`, `lib/saved-data/saved-sql-tool-items.ts`) lists each
 * row of the user's `saved_learn_cards` table. A row links to
 * `/reason-editor?flashcard=<id>` — the row's `client_id`, which is the
 * card's own `id` — and the editor opens its Flashcards manage overlay with
 * that card outlined (`flashcard-link-open.ts`).
 *
 * No imports on purpose: the app reads this module (its public subpath
 * `@debate-ai/editor/flashcard-link`) on the server, without loading the
 * engine.
 *
 * @module editor/flashcard-link
 */

/** The page that holds the flashcards. */
export const FLASHCARDS_PAGE_HREF = '/reason-editor';

/** Query parameter naming the flashcard a link opens. */
export const FLASHCARD_LINK_PARAM = 'flashcard';

/** `/reason-editor?flashcard=<id>`, or the plain page for a blank id. */
export function buildFlashcardOpenHref(id: string | null | undefined): string {
  const trimmed = id?.trim();
  if (!trimmed) return FLASHCARDS_PAGE_HREF;
  return `${FLASHCARDS_PAGE_HREF}?${FLASHCARD_LINK_PARAM}=${encodeURIComponent(trimmed)}`;
}

/** The card id a query string links to, or `null` when it names none (or only a blank one). */
export function readLinkedFlashcardId(search: string | null | undefined): string | null {
  if (!search) return null;
  const value = new URLSearchParams(search).get(FLASHCARD_LINK_PARAM);
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * `search` with the `?flashcard=` parameter dropped (keeping every other
 * parameter, such as the `?doc=` the REASON editor names its file with), so
 * a reload doesn't reopen the overlay. `null` when the parameter isn't there.
 */
export function searchWithoutFlashcardLink(search: string | null | undefined): string | null {
  const params = new URLSearchParams(search ?? '');
  if (!params.has(FLASHCARD_LINK_PARAM)) return null;
  params.delete(FLASHCARD_LINK_PARAM);
  const rest = params.toString();
  return rest ? `?${rest}` : '';
}
