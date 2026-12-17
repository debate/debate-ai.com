/**
 * @fileoverview The "arrives later" half of the editor's deep links
 * (`?quickCard=`, `?flashcardDeck=`, `?flashcard=`). Each link posts a
 * "not found" notice for an id this device doesn't hold yet, saying it may
 * not be synced here yet; this keeps watching the owning store so the item
 * opens once it does arrive (another tab's save, the desktop host's change,
 * an account merge that finished after the link gave up) — as long as the
 * notice is still up. Dismissing the notice stops the watch.
 *
 * No imports: the callers inject the store subscription and the notice
 * checks, so this stays testable on its own.
 *
 * @module editor/link-late-arrival
 */

/** How a link waits for an item that wasn't there yet. */
export interface LateArrivalWatch {
  /** Calls `fn` after every change to the owning store; returns the unsubscribe. */
  subscribe: (fn: () => void) => () => void;
  /** Whether the user is still waiting — the not-found notice is still up. */
  stillWaiting: () => boolean;
  /** Withdraws the not-found notice once the item has opened. */
  clear: () => void;
}

/**
 * Opens `id` the first time a store change brings it in, once, and clears
 * the not-found notice. Stops without opening as soon as a change finds the
 * notice gone (the user dismissed it and moved on). A late open that fails
 * is swallowed: the item is on this device, and its list still shows it.
 */
export function watchForLateArrival(
  id: string,
  has: (id: string) => boolean,
  open: (id: string) => void | Promise<void>,
  watch: LateArrivalWatch,
): void {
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
    if (!has(id)) return;
    finish();
    watch.clear();
    try {
      void Promise.resolve(open(id)).catch(() => {});
    } catch {
      // Same as a rejected open.
    }
  });
  // A subscribe that reports synchronously may have finished already.
  if (done) unsubscribe();
}
