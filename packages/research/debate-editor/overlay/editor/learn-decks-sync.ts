/**
 * Learn — account sync for custom DECKS (`deckId`/`name`/`cardIds`/
 * `createdAt`). Same split `learn-cards-sync.ts` established for card
 * content: one of Learn's 8 sub-collections gets its own bespoke sync
 * rather than the generic `TOOL_RECORD_COLLECTIONS` mechanism, because all
 * 8 live in one shared `pmd-learn-store` blob and the generic mechanism
 * would overwrite the other 7 on every write. The review log
 * (`learn-review-log-sync.ts`) gets the same treatment; no new sync
 * infrastructure for the remaining 5 sub-collections (schedules, anchors,
 * AI threads, notes, doc registry) — see those modules' own doc comments
 * for why those stay local-only.
 *
 * A deck's `cardIds` reference cards synced separately by
 * `learn-cards-sync.ts`; a deck can legitimately reference a card that
 * hasn't reached this device yet (e.g. a third device's card not yet
 * merged here), the same soft-reference gap `learn-cards-sync.ts` already
 * accepts for card content — no attempt to reconcile that here.
 *
 * `LearnStore` stays host-agnostic (no network/account knowledge) — this
 * class sits beside it, web-only (Electron's Learn store stays local-only
 * for now, same boundary `learn-cards-sync.ts` draws), and drives sync
 * purely through the store's existing public surface (`listDecks`,
 * `upsertDeck`, `subscribe`).
 *
 * `init()` — call once after `loadLearnStore()` resolves:
 *   1. Subscribes to the store's generic `subscribe()` (fires on *any*
 *      mutation — grading, notes, cards, ... — not just deck edits) and, on
 *      each notification, diffs the decks against what was last seen: a new
 *      deck is saved whole, a changed one sends one op per actual change
 *      (`addCardId`/`removeCardId`/`rename`, `learn-deck-op.ts`) so two
 *      devices editing one deck don't overwrite each other, and a deck no
 *      longer present is deleted from the account. Cards and decks missing
 *      from a `replaced` copy are never removed from the account: they may
 *      just not have been stored, and another tab sends its own removals.
 *      Until the account has answered, changes are only noted: the merge
 *      sends them.
 *   2. Merges with `/api/learn-decks` by `learn-decks-merge.ts`'s rules.
 *      Stays unsynced when signed out or the request fails.
 *
 * Nothing sent to the account blocks or rolls back the local change. What
 * fails is sent again by the next page load's merge, which relies on two
 * records kept per account in `localStorage`:
 *   - `pendingDeletes`: decks deleted here that the account hasn't confirmed.
 *   - `learn-deck-account-copies.ts`: each deck as the account last held it.
 *     A copy is stored only once this browser has stored the same deck as the
 *     one on screen (`recordCopies`). Otherwise a card whose local save failed
 *     (full storage) would look removed here, and the next merge would remove
 *     it from the account.
 *
 * The class (not just the `learnDecksSync` singleton below) is exported so
 * tests can construct isolated instances against a fresh `LearnStore`,
 * mirroring `LearnCardsSync`'s convention.
 *
 * `getDeckSyncStatus` gives each deck a "synced"/"pending"/"unknown" status by
 * comparing it with `landed`, the deck as the account last confirmed it.
 * `known` is separate: it follows every store change at once, purely to compute
 * the next diff. `onStatusChange` lets a caller (the deck-management UI) know
 * when a fire-and-forget push settles, since nothing else re-renders on that.
 */

import { createPendingAccountDeletes } from '@debate-ai/research-evidence/src/account-sync/pending-account-deletes';
import type { AccountRecords } from '@debate-ai/research-evidence/src/account-sync/synced-record-baseline';
import { LearnStore, type CustomDeck, type LearnStoreChange } from './learn-store.js';
import { learnStore } from './learn-store-host.js';
import { getElectronHost, getHost } from './host/index.js';
import {
  LEARN_DECK_COPIES_KEY,
  readLearnDeckCopies,
  updateLearnDeckCopies,
  writeLearnDeckCopies,
  type LearnDeckCopies,
} from './learn-deck-account-copies.js';
import { applyLearnDeckOp, type LearnDeckOp } from './learn-deck-op.js';
import { deckOps, planLearnDeckMerge, sameDeck } from './learn-decks-merge.js';
import {
  applyLearnDeckOpToAccount,
  deleteSavedLearnDeckFromAccount,
  listSavedLearnDecks,
  saveLearnDeckToAccount,
} from './learn-decks-client.js';

/**
 * Per-deck sync status, mirroring `debate-search-evidence`'s `ToolRecordSyncStatus`
 * shape: `"unknown"` before this deck has any confirmed landed value to
 * compare against (signed out, sync disabled, or the deck no longer exists
 * locally); `"pending"` once local content differs from — or has never
 * reached — the last confirmed landed value; `"synced"` once they match.
 */
export type LearnDeckSyncStatus = 'synced' | 'pending' | 'unknown';

/** Decks deleted here that the account hasn't confirmed removing yet. */
const pendingDeletes = createPendingAccountDeletes('learnDecks:pendingAccountDeletes');

export class LearnDecksSync {
  private remoteAvailable = false;
  /** The account answered that nobody is signed in. */
  private signedOut = false;
  /** The account the merge ran against, when its answer said. */
  private accountId: string | null = null;
  /** deckId → the deck when last seen, for diffing the next change. */
  private known = new Map<string, CustomDeck>();
  /** deckId → the deck as the account last confirmed holding it. */
  private landed = new Map<string, CustomDeck>();
  /** Ids whose `landed` copy isn't in `localStorage` yet. */
  private unrecorded = new Set<string>();
  /** The last account write per deck, so two for one deck can't land out of order. */
  private accountWrites = new Map<string, Promise<void>>();
  private initPromise: Promise<void> | null = null;
  private statusListeners = new Set<() => void>();
  private resolveReady!: () => void;
  private readonly readyPromise = new Promise<void>((resolve) => {
    this.resolveReady = resolve;
  });

  constructor(private readonly store: LearnStore) {}

  /**
   * Resolves once the first `init()` has finished its merge (or found
   * nothing to merge: signed out, a failed request, Electron) — whoever
   * called it. Lets a caller that didn't start the merge, such as a
   * `?flashcardDeck=` link (`flashcard-deck-link-open.ts`), wait for decks
   * adopted from the account. Pending until `init()` is called.
   */
  ready(): Promise<void> {
    return this.readyPromise;
  }

  /** Whether this browser is signed in and syncing decks to the account (web only — always `false` under Electron or before the first successful merge). */
  isSynced(): boolean {
    return this.remoteAvailable;
  }

  /**
   * Per-deck status — `"unknown"` while `isSynced()` is false, or once this
   * deck no longer exists locally; otherwise `"synced"` iff its current
   * name/cardIds match the last confirmed landed value, `"pending"`
   * otherwise (never landed, or changed locally since it last did).
   */
  getDeckSyncStatus(deckId: string): LearnDeckSyncStatus {
    if (!this.remoteAvailable) return 'unknown';
    const current = this.store.listDecks().find((d) => d.deckId === deckId);
    if (!current) return 'unknown';
    const landed = this.landed.get(deckId);
    if (!landed) return 'pending';
    return sameDeck(landed, current) ? 'synced' : 'pending';
  }

  /** Notified whenever a deck's landed status changes — e.g. to refresh a per-deck sync badge once a fire-and-forget push settles. Returns an unsubscribe function. */
  onStatusChange(listener: () => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  private notifyStatus(): void {
    for (const listener of this.statusListeners) listener();
  }

  /** Notes the copies of decks the account now holds. */
  private markLanded(...decks: CustomDeck[]): void {
    for (const deck of decks) {
      this.landed.set(deck.deckId, cloneDeck(deck));
      this.unrecorded.add(deck.deckId);
    }
    this.notifyStatus();
    void this.recordCopies();
  }

  /**
   * Stores the `landed` copies whose deck this browser has stored as it is on
   * screen (see the module doc). The others wait for the next call.
   */
  private async recordCopies(): Promise<void> {
    const { accountId } = this;
    if (!accountId || this.unrecorded.size === 0) return;
    const json = await getHost().readLearnStore().catch(() => null);
    const canonical = new LearnStore();
    canonical.loadJson(json);
    const stored = new Map(canonical.listDecks().map((deck) => [deck.deckId, deck]));
    const shown = new Map(this.store.listDecks().map((deck) => [deck.deckId, deck]));
    const ready = [...this.unrecorded].filter((id) => {
      const a = stored.get(id);
      const b = shown.get(id);
      return a && b ? sameDeck(a, b) : a === b;
    });
    if (ready.length === 0) return;
    updateLearnDeckCopies(accountId, (copies) => {
      for (const id of ready) {
        const deck = this.landed.get(id);
        if (deck) copies.set(id, deck);
      }
    });
    for (const id of ready) this.unrecorded.delete(id);
  }

  /**
   * Web-only best-effort merge + ongoing mirror of custom decks. Call once,
   * after `loadLearnStore()` resolves. Idempotent — a later call returns the
   * first call's promise, so it too waits for the merge; no-op under
   * Electron.
   */
  init(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.runInit().finally(() => this.resolveReady());
    }
    return this.initPromise;
  }

  private async runInit(): Promise<void> {
    if (getElectronHost()) return;

    // Before asking the account, so a delete made while it answers is noted.
    for (const deck of this.store.listDecks()) this.known.set(deck.deckId, cloneDeck(deck));
    const heldAtStart = new Set(this.known.keys());
    this.store.subscribe((change) => this.handleStoreChange(change));

    // Also before: a deck another tab saves meanwhile joins the stored copies
    // but not the answer, and would look deleted on another device.
    const copies = readLearnDeckCopies();
    const answer = await listSavedLearnDecks().catch(() => undefined);
    if (!answer) {
      this.signedOut = answer === null;
      return;
    }
    this.remoteAvailable = true;
    this.accountId = answer.accountId;
    this.mergeAccount(answer, copies, heldAtStart);
    this.followOtherTabs();
  }

  private mergeAccount(
    { records: remote, accountId }: AccountRecords<CustomDeck>,
    stored: LearnDeckCopies | null,
    heldAtStart: ReadonlySet<string>,
  ): void {
    const local = this.store.listDecks().map(cloneDeck);
    const copies = stored?.accountId === accountId ? stored.decks : new Map<string, CustomDeck>();
    const owner = this.deleteOwner();
    const mine = pendingDeletes.entries().filter((entry) => entry.accountId === owner);
    const plan = planLearnDeckMerge({
      local,
      remote,
      copies: accountId ? copies : null,
      heldAtStart,
      pendingDeletes: new Set(mine.map(({ id }) => id)),
    });

    // Known first, so `handleStoreChange` doesn't take the merge for the user's edits.
    for (const deck of plan.adopt) {
      this.known.set(deck.deckId, cloneDeck(deck));
      this.store.upsertDeck(cloneDeck(deck));
    }
    for (const id of plan.drop) {
      this.known.delete(id);
      this.store.deleteDeck(id);
    }

    if (accountId) {
      const present = new Set([...local, ...remote].map((deck) => deck.deckId));
      writeLearnDeckCopies({ accountId, decks: new Map([...copies].filter(([id]) => present.has(id))) });
    }
    this.markLanded(...remote);

    for (const deck of plan.push) this.inBackground(deck.deckId, () => this.saveWhole(deck));
    for (const { deck, ops } of plan.edits) this.inBackground(deck.deckId, () => this.sendOps(deck, ops));
    // An answer that doesn't name its account may be incomplete or someone
    // else's, so its deletes wait for one that does.
    if (!accountId) return;
    for (const id of plan.settledDeletes) pendingDeletes.delete(id, accountId);
    for (const id of plan.resendDeletes) this.deleteInBackground(id);
  }

  /** Takes over what another tab's saves confirmed, for `getDeckSyncStatus`. */
  private followOtherTabs(): void {
    window.addEventListener('storage', (event) => {
      if (event.key !== LEARN_DECK_COPIES_KEY) return;
      const copies = readLearnDeckCopies();
      if (!copies || copies.accountId !== this.accountId) return;
      for (const [id, deck] of copies.decks) if (!this.unrecorded.has(id)) this.landed.set(id, deck);
      this.notifyStatus();
    });
  }

  private handleStoreChange(change: LearnStoreChange): void {
    const seen = new Set<string>();
    for (const deck of this.store.listDecks()) {
      const id = deck.deckId;
      seen.add(id);
      const prev = this.known.get(id);
      // Cloned: `deck` is the store's own object, which it changes in place.
      const next = cloneDeck(deck);
      const ops = prev ? deckOps(prev, next) : [];
      if (prev && ops.length === 0) continue;
      this.known.set(id, next);
      if (!this.remoteAvailable) continue;
      if (!prev) {
        this.inBackground(id, () => this.saveWhole(next));
        continue;
      }
      const sendable = change === 'replaced' ? ops.filter((op) => op.removeCardId === undefined) : ops;
      if (sendable.length > 0) this.inBackground(id, () => this.sendOps(next, sendable));
    }
    const gone = [...this.known.keys()].filter((id) => !seen.has(id));
    for (const id of gone) this.known.delete(id);
    if (change === 'replaced') {
      void this.recordCopies();
      return;
    }
    this.noteDeletes(gone);
    if (this.remoteAvailable) for (const id of gone) this.deleteInBackground(id);
  }

  /** Whose account a delete made now is for: the one merged with, else the one this browser last synced decks with. */
  private deleteOwner(): string | null {
    return this.accountId ?? readLearnDeckCopies()?.accountId ?? null;
  }

  /** Remembers deletes until the account confirms them. */
  private noteDeletes(ids: readonly string[]): void {
    const owner = this.deleteOwner();
    if (ids.length === 0 || this.signedOut || !owner) return;
    pendingDeletes.add(ids, Date.now(), owner);
  }

  /** Sends an account write, once the earlier one for the same deck is done,
   *  without waiting. What fails is sent again by the next page load's merge. */
  private inBackground(id: string, send: () => Promise<void>): void {
    const earlier = this.accountWrites.get(id);
    const settled: Promise<void> = (earlier ? earlier.then(send) : send())
      .catch(() => {})
      .then(() => {
        if (this.accountWrites.get(id) === settled) this.accountWrites.delete(id);
      });
    this.accountWrites.set(id, settled);
  }

  private async saveWhole(deck: CustomDeck): Promise<void> {
    await saveLearnDeckToAccount(deck);
    this.markLanded(deck);
  }

  /**
   * Sends changes to a deck one op at a time, so what another device changed
   * in it is left alone. `deck` is the deck with every op applied: it is saved
   * whole if the account doesn't have the deck (a 404), because its first save
   * failed or another device deleted it.
   */
  private async sendOps(deck: CustomDeck, ops: readonly LearnDeckOp[]): Promise<void> {
    for (const op of ops) {
      if (!(await applyLearnDeckOpToAccount(deck.deckId, op))) return this.saveWhole(deck);
      this.markLanded(applyLearnDeckOp(this.landed.get(deck.deckId) ?? deck, op));
    }
  }

  private deleteInBackground(id: string): void {
    const owner = this.deleteOwner();
    this.inBackground(id, async () => {
      await deleteSavedLearnDeckFromAccount(id);
      pendingDeletes.delete(id, owner);
      this.landed.delete(id);
      this.unrecorded.delete(id);
      if (owner) updateLearnDeckCopies(owner, (copies) => copies.delete(id));
    });
  }
}

function cloneDeck(deck: CustomDeck): CustomDeck {
  return { ...deck, cardIds: [...deck.cardIds] };
}

export const learnDecksSync = new LearnDecksSync(learnStore);
