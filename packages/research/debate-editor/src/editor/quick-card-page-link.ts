/**
 * @fileoverview Deep links to one saved quick card.
 *
 * Settings → More saved work → **Quick cards** → **Manage** (in
 * `apps/debate-ai.com`, `lib/saved-data/saved-sql-tool-items.ts`) lists each
 * row of the user's `saved_quick_cards` table. A row links to
 * `/reason-editor?quickCard=<id>` — the row's `client_id`, which is the
 * card's own `id` — and the editor opens the Quick Cards manage overlay with
 * that card selected (`quick-card-link-open.ts`).
 *
 * No imports on purpose: the app reads this module (its public subpath
 * `@debate-ai/editor/quick-card-link`) on the server, without loading the
 * engine.
 *
 * @module editor/quick-card-page-link
 */

/** The page that holds the Quick Cards library. */
export const QUICK_CARDS_PAGE_HREF = '/reason-editor';

/** Query parameter naming the quick card a link opens. */
export const QUICK_CARD_LINK_PARAM = 'quickCard';

/** `/reason-editor?quickCard=<id>`, or the plain page for a blank id. */
export function buildQuickCardOpenHref(id: string | null | undefined): string {
  const trimmed = id?.trim();
  if (!trimmed) return QUICK_CARDS_PAGE_HREF;
  return `${QUICK_CARDS_PAGE_HREF}?${QUICK_CARD_LINK_PARAM}=${encodeURIComponent(trimmed)}`;
}

/** The quick-card id a query string links to, or `null` when it names none (or only a blank one). */
export function readLinkedQuickCardId(search: string | null | undefined): string | null {
  if (!search) return null;
  const value = new URLSearchParams(search).get(QUICK_CARD_LINK_PARAM);
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * `search` with the `?quickCard=` parameter dropped (keeping every other
 * parameter, such as the `?doc=` the REASON editor names its file with), so
 * a reload doesn't reopen the overlay. `null` when the parameter isn't there.
 */
export function searchWithoutQuickCardLink(search: string | null | undefined): string | null {
  const params = new URLSearchParams(search ?? '');
  if (!params.has(QUICK_CARD_LINK_PARAM)) return null;
  params.delete(QUICK_CARD_LINK_PARAM);
  const rest = params.toString();
  return rest ? `?${rest}` : '';
}
