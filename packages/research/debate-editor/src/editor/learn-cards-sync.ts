/**
 * Learn — account sync for flashcard CONTENT only (`id`/`type`/`front`/
 * `back`; no schedule, anchor, AI thread, note, review log, deck, or doc
 * registry). Splits the same way `quick-cards-store.ts` does ("the card
 * DEFINITION is the durable, shareable unit; per-user scheduling/
 * retrieval state isn't part of a quick card"): a restored card starts
 * fresh (no due date pressure) on whichever device adopts it, which is
 * already how `learnStore.upsertCard` treats a card with no schedule, and
 * already how the manage GUI's own JSON export/import round-trips a card
 * with `schedule: null` (§ its module doc). Decks (`learn-decks-sync.ts`)
 * and the review log (`learn-review-log-sync.ts`) each get their own
 * bespoke sync the same way; no new sync infrastructure for the remaining
 * 5 sub-collections (schedule, anchor, AI thread, note, doc registry) —
 * see those modules' own doc comments for why those stay local-only.
 *
 * `LearnStore` stays host-agnostic (no network/account knowledge) — this
 * class sits beside it, web-only (Electron's Learn store stays local-only
 * for now, same boundary `quick-cards-store.ts` draws for its own
 * Electron backend), and drives sync purely through the store's existing
 * public surface (`listCards`, `upsertCard`, `subscribe`).
 *
 * `init()` — call once after `loadLearnStore()` resolves:
 *   1. Subscribes to the store's generic `subscribe()` (fires on *any*
 *      mutation — grading, notes, decks, ... — not just card edits) and, on
 *      each notification, compares the cards' content with what was last
 *      seen: a new or changed card is pushed, a card no longer present is
 *      deleted from the account — but only after an edit in this tab
 *      (`LearnStoreChange`). The canonical copy replaces this tab's after
 *      every operation, and a card missing from it may just not have been
 *      stored (full storage, a refused operation), so that never deletes the
 *      account's. Another tab's delete is sent by that tab. This catches
 *      every card-mutating path without `LearnStore` naming them. Until the
 *      account has answered, changes are only noted: the merge sends them.
 *   2. Merges with `/api/learn-cards` by `account-record-merge.ts`'s rules:
 *      the copy edited last wins, a card only one side holds is copied to
 *      the other, and a card deleted on either side stays deleted. Stays
 *      unsynced when signed out or the request fails.
 *
 * Nothing sent to the account blocks or rolls back the local change. What
 * fails is sent again by the next page load's merge, which relies on two
 * records kept per account in `localStorage`:
 *   - `pendingDeletes`: cards deleted here that the account hasn't confirmed.
 *   - `accountBaseline`: the content the account last held for each card, so
 *     a card another device deleted isn't taken for one never uploaded.
 *
 * A push can hit a stale-write conflict (`hasLearnCardSaveConflict`) when
 * another device already saved a newer edit of the same card: the account
 * answers 409 with that edit, and this browser adopts it.
 *
 * The class (not just the `learnCardsSync` singleton below) is exported so
 * tests can construct isolated instances against a fresh `LearnStore`,
 * mirroring `quick-cards-store.ts`'s `QuickCardsStore` convention.
 */

import { createPendingAccountDeletes } from '@debate-ai/research-evidence/src/account-sync/pending-account-deletes';
import { lastSyncedAccountId } from '@debate-ai/research-evidence/src/account-sync/synced-id-baseline';
import {
  createSyncedRecordBaseline,
  type AccountRecords,
  type RecordVersion,
  type SyncedRecordMerge,
} from '@debate-ai/research-evidence/src/account-sync/synced-record-baseline';
import { planAccountRecordMerge } from './account-record-merge.js';
import type { CardDef, LearnStore, LearnStoreChange } from './learn-store.js';
import { learnStore, localToday } from './learn-store-host.js';
import { getElectronHost } from './host/index.js';
import {
  deleteSavedLearnCardFromAccount,
  listSavedLearnCards,
  saveLearnCardToAccount,
} from './learn-cards-client.js';

/** Cards deleted here that the account hasn't confirmed removing yet. */
const pendingDeletes = createPendingAccountDeletes('learnCards:pendingAccountDeletes');

function contentKey(card: CardDef): string {
  return JSON.stringify([card.type, card.front, card.back]);
}

/** A 53-bit hash of `text` (cyrb53). */
function hash(text: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/**
 * Which version of a card the account baseline remembers: its content, not its
 * `updatedAt`. An edit is stamped twice, by this tab's copy (the one pushed)
 * and then by the canonical copy that replaces it, so the stored time rarely
 * equals the account's.
 */
function versionOf(card: CardDef): RecordVersion {
  return { id: card.id, updatedAt: hash(contentKey(card)) };
}

export class LearnCardsSync {
  private remoteAvailable = false;
  /** The account answered that nobody is signed in. */
  private signedOut = false;
  /** The account the merge ran against, when its answer said. */
  private accountId: string | null = null;
  /** cardId → its content when last seen, for diffing the next change. */
  private known = new Map<string, string>();
  /** Which content the account held for each card at the last merge or save. */
  private readonly accountBaseline = createSyncedRecordBaseline('learnCards');
  /** The last account write per card, so two for one card can't land out of order. */
  private accountWrites = new Map<string, Promise<void>>();
  private initPromise: Promise<void> | null = null;
  private resolveReady!: () => void;
  private readonly readyPromise = new Promise<void>((resolve) => {
    this.resolveReady = resolve;
  });

  constructor(
    private readonly store: LearnStore,
    private readonly today: () => string = localToday,
  ) {}

  /** Whether this browser is signed in and syncing flashcard content to the account (web only — always `false` under Electron or before the first successful merge). */
  isSynced(): boolean {
    return this.remoteAvailable;
  }

  /**
   * Resolves once the first `init()` has finished its merge (or found
   * nothing to merge: signed out, a failed request, Electron) — whoever
   * called it. Lets a caller that didn't start the merge, such as a
   * `?flashcard=` link (`flashcard-link-open.ts`), wait for cards adopted
   * from the account. Pending until `init()` is called.
   */
  ready(): Promise<void> {
    return this.readyPromise;
  }

  /**
   * Web-only best-effort merge + ongoing mirror of flashcard content. Call
   * once, after `loadLearnStore()` resolves. Idempotent — a later call
   * returns the first call's promise, so it too waits for the merge; no-op
   * under Electron.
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
    for (const card of this.store.listCards()) this.known.set(card.id, contentKey(card));
    const heldAtStart = new Set(this.known.keys());
    this.store.subscribe((change) => this.handleStoreChange(change));

    const merge = this.accountBaseline.startMerge();
    const answer = await listSavedLearnCards().catch(() => undefined);
    if (!answer) {
      this.signedOut = answer === null;
      return;
    }
    this.remoteAvailable = true;
    this.accountId = answer.accountId;
    this.mergeAccount(answer, merge, heldAtStart);
  }

  private mergeAccount(
    { records: remote, accountId }: AccountRecords<CardDef>,
    merge: SyncedRecordMerge,
    heldAtStart: ReadonlySet<string>,
  ): void {
    const local = this.store.listCards();
    const owner = this.deleteOwner();
    const mine = pendingDeletes.entries().filter((entry) => entry.accountId === owner);
    const plan = planAccountRecordMerge({
      local,
      remote,
      heldAtStart,
      pendingDeletes: new Map(mine.map(({ id, deletedAt }) => [id, deletedAt])),
      deletedElsewhere: merge.settle(accountId, local.map(versionOf), remote.map(versionOf)),
      sameContent: (a, b) => contentKey(a) === contentKey(b),
    });

    const held = new Set(local);
    const kept = new Set(plan.cards.map((card) => card.id));
    for (const card of plan.cards) if (!held.has(card)) this.adopt(card);
    for (const { id } of local) {
      if (kept.has(id)) continue;
      // Forgotten first, so `handleStoreChange` doesn't take this for the user's delete.
      this.known.delete(id);
      this.store.deleteCard(id);
    }

    for (const card of plan.push) this.pushInBackground(card);
    // An answer that doesn't name its account may be incomplete or someone
    // else's, so its deletes wait for one that does.
    if (!accountId) return;
    for (const id of plan.settledDeletes) pendingDeletes.delete(id, accountId);
    for (const id of plan.resendDeletes) this.deleteInBackground(id);
  }

  /** Takes the account's copy of a card. Noted as known first, so `handleStoreChange` doesn't push it back. */
  private adopt(card: CardDef): void {
    this.known.set(card.id, contentKey(card));
    // A card saved before `updatedAt` existed stays oldest: stamped now, it would beat a real edit made elsewhere.
    this.store.upsertCard({ ...card, updatedAt: card.updatedAt ?? 0 }, this.today());
  }

  /** Whose account a delete made now is for: the one merged with, else the one this browser last synced with. */
  private deleteOwner(): string | null {
    return this.accountId ?? lastSyncedAccountId();
  }

  /** Remembers deletes until the account confirms them. */
  private noteDeletes(ids: readonly string[]): void {
    const owner = this.deleteOwner();
    if (ids.length === 0 || this.signedOut || !owner) return;
    pendingDeletes.add(ids, Date.now(), owner);
    this.accountBaseline.forget(ids);
  }

  /** Sends an account write once the earlier one for the same card is done. */
  private inOrder(id: string, send: () => Promise<void>): Promise<void> {
    const earlier = this.accountWrites.get(id);
    const sent = earlier ? earlier.then(send) : send();
    const finish = (): void => {
      if (this.accountWrites.get(id) === settled) this.accountWrites.delete(id);
    };
    const settled: Promise<void> = sent.then(finish, finish);
    this.accountWrites.set(id, settled);
    return sent;
  }

  /** Pushes a card without waiting. A failed push is sent again by the next page load's merge. */
  private pushInBackground(card: CardDef): void {
    void this.inOrder(card.id, () => this.pushToAccount(card)).catch(() => {});
  }

  /** Deletes a card from the account without waiting. A failed delete stays
   *  in `pendingDeletes`, and the next page load's merge sends it again. */
  private deleteInBackground(id: string): void {
    const owner = this.deleteOwner();
    void this.inOrder(id, () => deleteSavedLearnCardFromAccount(id))
      .then(() => {
        pendingDeletes.delete(id, owner);
        // Again: a save still under way when the card was deleted has listed it since.
        this.accountBaseline.forget([id]);
      })
      .catch(() => {});
  }

  /** Pushes a card to the account; on a stale-write conflict (409 — the
   *  account already has a newer edit of this card from another device),
   *  adopts that newer version. A card deleted or edited again here
   *  meanwhile is left alone. */
  private async pushToAccount(card: CardDef): Promise<void> {
    const confirm = this.accountBaseline.trackSave(versionOf(card));
    const result = await saveLearnCardToAccount(card);
    if (!result.conflict) {
      confirm();
      return;
    }
    const { current } = result;
    this.accountBaseline.trackSave(versionOf(current))();
    const held = this.store.getCard(current.id);
    if (held && (current.updatedAt ?? 0) > (held.updatedAt ?? 0)) this.adopt(current);
  }

  private handleStoreChange(change: LearnStoreChange): void {
    const seen = new Set<string>();
    for (const card of this.store.listCards()) {
      seen.add(card.id);
      const key = contentKey(card);
      if (this.known.get(card.id) === key) continue;
      this.known.set(card.id, key);
      if (this.remoteAvailable) this.pushInBackground(card);
    }
    const gone = [...this.known.keys()].filter((id) => !seen.has(id));
    for (const id of gone) this.known.delete(id);
    if (change === 'replaced') return;
    this.noteDeletes(gone);
    if (this.remoteAvailable) for (const id of gone) this.deleteInBackground(id);
  }
}

export const learnCardsSync = new LearnCardsSync(learnStore);
