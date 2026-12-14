/**
 * @fileoverview Acts on a `?quickCard=<id>` link (see `quick-card-link.ts`):
 * once the quick-card library has loaded and merged with the account, opens
 * the Quick Cards manage overlay with that card selected, or — for an id that
 * isn't in this device's library — posts a notice saying so. Either way the
 * parameter is dropped from the address so a reload doesn't act on it again.
 *
 * The notice says the card may not be synced here yet, so it keeps watching:
 * if the card later lands in the library (another tab's save, the desktop
 * host's change, a sync conflict adopting the account's copy) while the
 * notice is still under the status chip, the overlay opens on it then and the
 * notice is withdrawn. Dismissing the notice stops the watch.
 *
 * Called once from the React shell's boot (`../react/singleton.ts`). The
 * engine modules are imported lazily so the shell's boot path doesn't grow,
 * and every collaborator is injectable for tests.
 *
 * @module editor/quick-card-link-open
 */

import { readLinkedQuickCardId, searchWithoutQuickCardLink } from './quick-card-link.js';

/** What {@link openLinkedQuickCard} did with a link. */
export type QuickCardLinkOutcome = 'none' | 'opened' | 'missing';

export interface QuickCardLinkDeps {
  /** Resolves once the library has loaded and merged with the account. */
  ready: () => Promise<void>;
  /** Whether the library holds a card with this id. */
  has: (id: string) => boolean;
  /** Opens the manage overlay with this card selected. */
  open: (id: string) => Promise<void>;
  /** Tells the user the linked card isn't on this device. */
  notify: (message: string) => void;
  /** When given, a card that is missing at first is opened if it arrives later. */
  watch?: QuickCardLateArrivalWatch;
}

/** How {@link openLinkedQuickCard} waits for a card that wasn't there yet. */
export interface QuickCardLateArrivalWatch {
  /** Calls `fn` after every change to the library; returns the unsubscribe. */
  subscribe: (fn: () => void) => () => void;
  /** Whether the user is still waiting — the not-found notice is still up. */
  stillWaiting: () => boolean;
  /** Withdraws the not-found notice once the card has opened. */
  clear: () => void;
}

/** The notice for a linked card this device doesn't have. */
export const MISSING_QUICK_CARD_MESSAGE =
  "This quick card isn't in this device's library. It may have been removed, or not synced here yet — open Quick Cards to look for it.";

/**
 * Opens the quick card `id` once the library is ready. A blank id does
 * nothing; a failed load counts as "not found" rather than throwing.
 */
export async function openLinkedQuickCard(id: string | null, deps: QuickCardLinkDeps): Promise<QuickCardLinkOutcome> {
  const trimmed = id?.trim();
  if (!trimmed) return 'none';
  try {
    await deps.ready();
  } catch {
    // The library may still hold what loaded before the failure.
  }
  if (!deps.has(trimmed)) {
    deps.notify(MISSING_QUICK_CARD_MESSAGE);
    if (deps.watch) watchForLateQuickCard(trimmed, deps, deps.watch);
    return 'missing';
  }
  await deps.open(trimmed);
  return 'opened';
}

/**
 * Opens `id` the first time a library change brings it in, once, and clears
 * the not-found notice. Stops without opening as soon as a change finds the
 * notice gone (the user dismissed it and moved on).
 */
function watchForLateQuickCard(id: string, deps: QuickCardLinkDeps, watch: QuickCardLateArrivalWatch): void {
  let done = false;
  let unsubscribe: (() => void) | null = null;
  const finish = () => {
    done = true;
    unsubscribe?.();
  };
  unsubscribe = watch.subscribe(() => {
    if (done) return;
    if (!watch.stillWaiting()) {
      finish();
      return;
    }
    if (!deps.has(id)) return;
    finish();
    watch.clear();
    void deps.open(id).catch(() => {
      // The card is in the library; Quick Cards still lists it.
    });
  });
  // A subscribe that reports synchronously may have finished already.
  if (done) unsubscribe();
}

/**
 * Reads `?quickCard=` from the current address and acts on it (see
 * {@link openLinkedQuickCard}), then drops the parameter. A no-op without
 * the parameter or outside a browser.
 */
export async function openQuickCardFromLocation(): Promise<QuickCardLinkOutcome> {
  if (typeof window === 'undefined') return 'none';
  const id = readLinkedQuickCardId(window.location.search);
  if (!id) return 'none';
  const noticeKey = `quick-card-link:${id}`;
  const [{ quickCardsStore }, { quickCardsManageUI }, { postNotice, hasNotice, clearNotice }] = await Promise.all([
    import('./quick-cards-store.js'),
    import('./quick-cards-manage-ui.js'),
    import('./status-notices.js'),
  ]);
  const outcome = await openLinkedQuickCard(id, {
    ready: () => quickCardsStore.ready(),
    has: (cardId) => quickCardsStore.list().some((card) => card.id === cardId),
    open: async (cardId) => {
      await quickCardsManageUI.open({ selectId: cardId });
      // The overlay selects the card but doesn't scroll to it; in a long
      // library the row would sit out of sight.
      document.querySelector<HTMLElement>('.pmd-qc-manage-row-active')?.scrollIntoView?.({ block: 'nearest' });
    },
    notify: (message) => postNotice({ severity: 'info', title: 'Quick card not found', body: message, key: noticeKey }),
    watch: {
      subscribe: (fn) => quickCardsStore.subscribe(fn),
      stillWaiting: () => hasNotice(noticeKey),
      clear: () => clearNotice(noticeKey),
    },
  });
  const rest = searchWithoutQuickCardLink(window.location.search);
  if (rest !== null) {
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest}${window.location.hash}`);
  }
  return outcome;
}
