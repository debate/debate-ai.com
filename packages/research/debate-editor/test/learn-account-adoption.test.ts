/**
 * @fileoverview The Learn account syncs on the store the app really gives
 * them: `createLearnMirror` over `BrowserHost`, where the canonical copy lives
 * in `localStorage` and replaces this tab's after every operation. The other
 * sync tests use a bare `LearnStore`, which never replaces its contents, so
 * they can't see an adopted record vanish and be deleted from the account.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { BrowserHost } from '../src/editor/host/browser-host';
import {
  LEARN_MUTATIONS,
  LearnStore,
  reviewLogEntryId,
  type CardDef,
  type CustomDeck,
  type ReviewLogEntry,
} from '../src/editor/learn-store';
import { createLearnMirror, type LearnMirror, type LearnStoreHostLike } from '../src/editor/learn-store-host';
import { LearnCardsSync } from '../src/editor/learn-cards-sync';
import { LearnDecksSync } from '../src/editor/learn-decks-sync';
import { LearnReviewLogSync } from '../src/editor/learn-review-log-sync';

const TODAY = '2026-03-14';
const NOW = '2026-03-14T00:00:00.000Z';

const deck = (deckId: string): CustomDeck => ({ deckId, name: 'Impacts', cardIds: [], createdAt: NOW });
const card = (id: string): CardDef => ({ id, type: 'qa', front: 'Q', back: 'A', updatedAt: 1000 });
const entry = (cardId: string, at = NOW): ReviewLogEntry => ({
  cardId,
  at,
  grade: 'remembered',
  intervalBefore: 0,
  intervalAfter: 1,
});

/** An account behind the three Learn routes. `deletes` lists every DELETE as `route/id`. */
function stubAccount(held: { cards?: CardDef[]; decks?: CustomDeck[]; log?: ReviewLogEntry[] }) {
  const lists: Record<string, unknown[]> = {
    'learn-cards': held.cards ?? [],
    'learn-decks': held.decks ?? [],
    'learn-review-log': held.log ?? [],
  };
  const deletes: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const [, , route, id] = url.split('/');
      if (init?.method === 'DELETE') deletes.push(`${route}/${decodeURIComponent(id!)}`);
      return { ok: true, status: 200, headers: new Headers(), json: async () => lists[route!] };
    }),
  );
  return { deletes };
}

/** One tab: its mirror of the store, with all three syncs merged as `boot()` does. */
async function openTab(host: LearnStoreHostLike = new BrowserHost()): Promise<LearnMirror> {
  const mirror = createLearnMirror(() => host);
  await mirror.load();
  await Promise.all([
    new LearnCardsSync(mirror.store, () => TODAY).init(),
    new LearnDecksSync(mirror.store).init(),
    new LearnReviewLogSync(mirror.store).init(),
  ]);
  await mirror.settled();
  return mirror;
}

const contents = (store: LearnStore) => ({
  cards: store.listCards().map((c) => c.id),
  decks: store.listDecks().map((d) => d.deckId),
  log: store.listLog().map(reviewLogEntryId),
});

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('records adopted from the account', () => {
  const held = { cards: [card('c1')], decks: [deck('d1')], log: [entry('c1')] };
  const all = { cards: ['c1'], decks: ['d1'], log: [reviewLogEntryId(entry('c1'))] };

  it('are kept, in the tab and in storage, and never deleted from the account', async () => {
    const account = stubAccount(held);
    const { store, settled } = await openTab();

    // Any operation makes the canonical copy replace this tab's.
    store.registerDoc({ docId: 'doc', name: 'Case.cmir', format: 'cmir' });
    await settled();

    expect(account.deletes).toEqual([]);
    expect(contents(store)).toEqual(all);
    const stored = new LearnStore();
    stored.loadJson(await new BrowserHost().readLearnStore());
    expect(contents(stored)).toEqual(all);
  });

  it('stay in the account when browser storage is full', async () => {
    const account = stubAccount(held);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const { store, settled } = await openTab();

    store.registerDoc({ docId: 'doc', name: 'Case.cmir', format: 'cmir' });
    await settled();

    expect(account.deletes).toEqual([]);
  });

  it('stay in the account when the owner refuses the operation', async () => {
    const account = stubAccount(held);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { store } = await openTab({
      readLearnStore: async () => new LearnStore().toJson(),
      applyLearnOp: () => Promise.reject(new Error('refused')),
      onLearnStoreChanged: () => () => {},
    });

    expect(store.listDecks()).toEqual([]);
    expect(account.deletes).toEqual([]);
  });

  it('are deleted from the account when the user deletes them here', async () => {
    const account = stubAccount(held);
    const { store, settled } = await openTab();

    store.deleteDeck('d1');
    store.deleteCard('c1');
    await settled();

    expect(account.deletes.sort()).toEqual([
      'learn-cards/c1',
      'learn-decks/d1',
      `learn-review-log/${reviewLogEntryId(entry('c1'))}`,
    ]);
    expect(contents(store)).toEqual({ cards: [], decks: [], log: [] });
  });

  it('adopts a long review history as one operation', async () => {
    const log = Array.from({ length: 50 }, (_, i) => entry('c1', new Date(i * 1000).toISOString()));
    stubAccount({ log });
    const apply = vi.spyOn(BrowserHost.prototype, 'applyLearnOp');
    const { store } = await openTab();

    expect(store.listLog()).toHaveLength(50);
    expect(apply).toHaveBeenCalledTimes(1);
  });
});

describe('a change made in another tab', () => {
  it('is taken over without deleting from the account a second time', async () => {
    const account = stubAccount({ decks: [deck('d1'), deck('d2')] });
    const { store } = await openTab();

    const other = new LearnStore();
    other.loadJson(localStorage.getItem('pmd-learn-store'));
    other.deleteDeck('d1');
    window.dispatchEvent(new StorageEvent('storage', { key: 'pmd-learn-store', newValue: other.toJson() }));

    expect(store.listDecks().map((d) => d.deckId)).toEqual(['d2']);
    expect(account.deletes).toEqual([]);
  });
});

it('every LearnStore method that persists is an operation (drift guard)', () => {
  const persisting = Object.getOwnPropertyNames(LearnStore.prototype).filter((name) => {
    if (name === 'constructor' || name === 'changed') return false;
    const fn = (LearnStore.prototype as unknown as Record<string, unknown>)[name];
    return typeof fn === 'function' && String(fn).includes('this.changed(');
  });
  expect(persisting.sort()).toEqual([...LEARN_MUTATIONS].sort());
});
