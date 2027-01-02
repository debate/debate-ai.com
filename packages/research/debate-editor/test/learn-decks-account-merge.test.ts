/**
 * Custom decks across page loads and devices, on the store the app really uses
 * (`createLearnMirror` over `BrowserHost`) and against a fake account: changes
 * made on two devices are combined, unsent edits and deletes are sent again on
 * the next load, and a deck deleted on another device isn't pushed back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { BrowserHost } from '../src/editor/host/browser-host';
import { applyLearnDeckOp, type LearnDeckOp } from '../src/editor/learn-deck-op';
import { LearnDecksSync } from '../src/editor/learn-decks-sync';
import type { CustomDeck, LearnStore } from '../src/editor/learn-store';
import { createLearnMirror } from '../src/editor/learn-store-host';

const NOW = '2026-03-14T00:00:00.000Z';
const PENDING_KEY = 'learnDecks:pendingAccountDeletes';

const deck = (deckId: string, cardIds: string[] = [], name = deckId): CustomDeck => ({ deckId, name, cardIds, createdAt: NOW });

/** The account side: what `/api/learn-decks` holds and how it answers. */
const account = {
  id: 'alex' as string | null,
  /** False when a stored row couldn't be read: the list is incomplete and unnamed. */
  named: true,
  decks: new Map<string, CustomDeck>(),
  /** Verbs that answer 503. */
  down: new Set<string>(),
  /** Verbs that are carried out, but whose answer is lost. */
  lost: new Set<string>(),
  calls: [] as string[],
  /** Awaited before each answer, to hold a request open. */
  gate: undefined as ((call: string) => Promise<void> | undefined) | undefined,
};

function put(...decks: CustomDeck[]): void {
  for (const d of decks) account.decks.set(d.deckId, d);
}

/** What open pages listen with, so opening the next page can close them. */
let listening: EventListener[] = [];

function closePages(): void {
  for (const listener of listening) window.removeEventListener('storage', listener);
  listening = [];
}

beforeEach(() => {
  localStorage.clear();
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation(
    (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
      if (type === 'storage') listening.push(listener as EventListener);
      add(type, listener, options);
    },
  );
  Object.assign(account, {
    id: 'alex', named: true, decks: new Map(), down: new Set(), lost: new Set(), calls: [], gate: undefined,
  });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const id = url === '/api/learn-decks' ? null : decodeURIComponent(url.split('/').pop()!);
    const call = id === null ? method : `${method} ${id}`;
    account.calls.push(call);
    await account.gate?.(call);
    if (account.down.has(method)) return Response.json({ error: 'busy' }, { status: 503 });
    if (!account.id) return Response.json({ error: 'Sign in.' }, { status: 401 });
    if (id === null) {
      const headers = account.named ? { 'X-Account-Id': account.id } : undefined;
      return Response.json([...account.decks.values()], { headers });
    }
    const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : null;
    if (method === 'PUT') account.decks.set(id, (body as { deck: CustomDeck }).deck);
    else if (method === 'PATCH') {
      const current = account.decks.get(id);
      if (!current) return Response.json({ error: 'Not synced.' }, { status: 404 });
      account.decks.set(id, applyLearnDeckOp(current, body as LearnDeckOp));
    } else account.decks.delete(id);
    if (account.lost.has(method)) throw new TypeError('Failed to fetch');
    return Response.json({ success: true });
  });
});

afterEach(() => {
  closePages();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

/** Opens the editor in this browser, on whatever its storage holds. Doesn't wait for the account. */
async function startPage() {
  closePages();
  account.calls = [];
  const mirror = createLearnMirror(() => new BrowserHost());
  await mirror.load();
  const sync = new LearnDecksSync(mirror.store);
  return { store: mirror.store, sync, merged: sync.init() };
}

async function openPage() {
  const { store, sync, merged } = await startPage();
  await merged;
  await settle();
  return { store, sync };
}

/** Puts `decks` in this browser's storage while signed out. */
async function seedBrowser(...decks: CustomDeck[]): Promise<void> {
  const mirror = createLearnMirror(() => new BrowserHost());
  await mirror.load();
  for (const d of decks) mirror.store.upsertDeck(d);
  await mirror.settled();
}

const byId = (decks: Iterable<CustomDeck>) =>
  Object.fromEntries([...decks].map((d) => [d.deckId, [d.name, ...[...d.cardIds].sort()]]));
const shown = (store: LearnStore) => byId(store.listDecks());
const held = () => byId(account.decks.values());

describe('a deck changed on both sides', () => {
  it('takes the cards and name another device changed', async () => {
    put(deck('d', ['a', 'b']));
    await openPage();
    put(deck('d', ['b', 'c'], 'renamed'));

    const { store, sync } = await openPage();
    expect(shown(store)).toEqual({ d: ['renamed', 'b', 'c'] });
    expect(account.calls).toEqual(['GET']);
    expect(sync.getDeckSyncStatus('d')).toBe('synced');
  });

  it('combines them with changes made here that never arrived', async () => {
    put(deck('d', ['a', 'b', 'c']));
    const { store } = await openPage();
    account.down.add('PATCH');
    store.setDeckMembership('d', 'here', true);
    store.setDeckMembership('d', 'a', false);
    await settle();
    expect(held()).toEqual({ d: ['d', 'a', 'b', 'c'] });

    account.down.clear();
    put(deck('d', ['a', 'c', 'elsewhere'], 'renamed elsewhere'));
    const next = await openPage();
    expect(shown(next.store)).toEqual({ d: ['renamed elsewhere', 'c', 'elsewhere', 'here'] });
    expect(held()).toEqual(shown(next.store));
    expect(next.sync.getDeckSyncStatus('d')).toBe('synced');
  });

  it('sends a rename made here that never arrived', async () => {
    put(deck('d', ['a']));
    const { store } = await openPage();
    account.down.add('PATCH');
    store.renameDeck('d', 'renamed here');
    await settle();

    account.down.clear();
    await openPage();
    expect(held()).toEqual({ d: ['renamed here', 'a'] });
  });

  it('remembers changes that did arrive, so a later removal elsewhere stands', async () => {
    put(deck('d'));
    const { store } = await openPage();
    store.setDeckMembership('d', 'a', true);
    await settle();

    put(deck('d'));
    expect(shown((await openPage()).store)).toEqual({ d: ['d'] });
    expect(held()).toEqual({ d: ['d'] });
  });

  it('keeps the cards of both when nothing says which is older', async () => {
    await seedBrowser(deck('d', ['a', 'b'], 'name here'));
    put(deck('d', ['b', 'c'], 'name there'));
    const { store } = await openPage();
    expect(shown(store)).toEqual({ d: ['name there', 'a', 'b', 'c'] });
    expect(held()).toEqual(shown(store));
  });

  it('changes neither when the account list may be incomplete', async () => {
    await seedBrowser(deck('d', ['a']));
    put(deck('d', ['b']));
    account.named = false;
    const { store, sync } = await openPage();
    expect(shown(store)).toEqual({ d: ['d', 'a'] });
    expect(account.calls).toEqual(['GET']);
    expect(sync.getDeckSyncStatus('d')).toBe('pending');
  });
});

describe('a deck deleted here', () => {
  it('stays deleted when the account could not be told, and is sent again', async () => {
    put(deck('a'), deck('b'));
    const { store } = await openPage();
    account.down.add('DELETE');
    store.deleteDeck('a');
    await settle();
    expect(account.decks.has('a')).toBe(true);

    account.down.clear();
    expect(shown((await openPage()).store)).toEqual({ b: ['b'] });
    expect(held()).toEqual({ b: ['b'] });
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it('stays deleted when the account could not be loaded', async () => {
    put(deck('a'));
    await openPage();
    account.down.add('GET');
    (await openPage()).store.deleteDeck('a');
    await settle();
    expect(account.calls).toEqual(['GET']);

    account.down.clear();
    expect(shown((await openPage()).store)).toEqual({});
    expect(held()).toEqual({});
  });

  it('stays deleted when the account was still answering', async () => {
    put(deck('a'));
    await openPage();
    let answer!: () => void;
    const open = new Promise<void>((resolve) => (answer = resolve));
    account.gate = (call) => (call === 'GET' ? open : undefined);

    const { store, merged } = await startPage();
    store.deleteDeck('a');
    answer();
    await merged;
    await settle();
    expect(shown(store)).toEqual({});
    expect(held()).toEqual({});
  });

  it('comes back when another device changed it', async () => {
    put(deck('a'));
    const { store } = await openPage();
    account.down.add('DELETE');
    store.deleteDeck('a');
    await settle();

    account.down.clear();
    put(deck('a', ['new']));
    expect(shown((await openPage()).store)).toEqual({ a: ['a', 'new'] });
    expect(account.calls).toEqual(['GET']);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("is not deleted from the next person's account", async () => {
    put(deck('a'));
    const { store } = await openPage();
    account.down.add('DELETE');
    store.deleteDeck('a');
    await settle();

    account.down.clear();
    account.id = 'sam';
    expect(shown((await openPage()).store)).toEqual({ a: ['a'] });
    expect(account.decks.has('a')).toBe(true);
  });

  it('is gone from the account when its first save was still under way', async () => {
    const { store } = await openPage();
    let saved!: () => void;
    const open = new Promise<void>((resolve) => (saved = resolve));
    account.gate = (call) => (call.startsWith('PUT') ? open : undefined);
    store.createDeck('New', 'a', NOW);
    store.deleteDeck('a');
    saved();
    await settle();
    expect(account.calls).toEqual(['GET', 'PUT a', 'DELETE a']);
    expect(held()).toEqual({});
  });
});

describe('a deck deleted on another device', () => {
  it('is dropped here, not pushed back', async () => {
    put(deck('a'), deck('b'));
    await openPage();
    account.decks.delete('a');
    expect(shown((await openPage()).store)).toEqual({ b: ['b'] });
    expect(account.calls).toEqual(['GET']);
  });

  it('is dropped when it was made and changed here', async () => {
    const { store } = await openPage();
    store.createDeck('New', 'a', NOW);
    store.setDeckMembership('a', 'card', true);
    await settle();
    expect(held()).toEqual({ a: ['New', 'card'] });

    account.decks.delete('a');
    expect(shown((await openPage()).store)).toEqual({});
    expect(account.calls).toEqual(['GET']);
  });

  it('is kept and pushed when it was changed here since', async () => {
    put(deck('a'));
    const { store } = await openPage();
    account.down.add('PATCH');
    store.setDeckMembership('a', 'card', true);
    await settle();

    account.down.clear();
    account.decks.delete('a');
    expect(shown((await openPage()).store)).toEqual({ a: ['a', 'card'] });
    expect(held()).toEqual({ a: ['a', 'card'] });
  });

  it('is kept when the account list may be incomplete, or is another account’s', async () => {
    put(deck('a'));
    await openPage();
    account.decks.clear();
    account.named = false;
    account.down.add('PUT');
    expect(shown((await openPage()).store)).toEqual({ a: ['a'] });

    Object.assign(account, { named: true, id: 'sam' });
    expect(shown((await openPage()).store)).toEqual({ a: ['a'] });
  });
});

describe('a change whose answer was lost', () => {
  it('is settled by the next page load', async () => {
    put(deck('d', ['a']));
    const { store, sync } = await openPage();
    account.lost.add('PATCH');
    store.setDeckMembership('d', 'b', true);
    await settle();
    expect(sync.getDeckSyncStatus('d')).toBe('pending');

    account.lost.clear();
    const next = await openPage();
    expect(held()).toEqual({ d: ['d', 'a', 'b'] });
    expect(account.calls).toEqual(['GET']);
    expect(next.sync.getDeckSyncStatus('d')).toBe('synced');
  });
});

describe('a deck this browser could not store', () => {
  /** Makes only the Learn store fail to save, as when it no longer fits. */
  function fillStorage() {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const setItem = Storage.prototype.setItem;
    return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === 'pmd-learn-store') throw new DOMException('full', 'QuotaExceededError');
      setItem.call(this, key, value);
    });
  }

  it('keeps a card added here in the account', async () => {
    put(deck('d'));
    const { store } = await openPage();
    const full = fillStorage();
    store.setDeckMembership('d', 'a', true);
    await settle();
    full.mockRestore();

    expect(shown((await openPage()).store)).toEqual({ d: ['d', 'a'] });
    expect(held()).toEqual({ d: ['d', 'a'] });
  });

  it('keeps a card adopted from the account in the account', async () => {
    put(deck('d'));
    await openPage();
    put(deck('d', ['elsewhere']));
    const full = fillStorage();
    await openPage();
    full.mockRestore();

    expect(shown((await openPage()).store)).toEqual({ d: ['d', 'elsewhere'] });
    expect(held()).toEqual({ d: ['d', 'elsewhere'] });
  });
});

describe('another tab', () => {
  const fromOtherTab = (key: string, newValue: string) => {
    localStorage.setItem(key, newValue);
    window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
  };

  it('sends its own removal of a card, and this one shows it as saved once it has', async () => {
    put(deck('d', ['a', 'b']));
    const { store, sync } = await openPage();

    const stored = JSON.parse(localStorage.getItem('pmd-learn-store')!) as { decks: CustomDeck[] };
    fromOtherTab('pmd-learn-store', JSON.stringify({ ...stored, decks: [deck('d', ['b'])] }));
    await settle();
    expect(shown(store)).toEqual({ d: ['d', 'b'] });
    expect(account.calls).toEqual(['GET']);
    expect(sync.getDeckSyncStatus('d')).toBe('pending');

    fromOtherTab('learnDecks:accountCopies', JSON.stringify({ accountId: 'alex', decks: [deck('d', ['b'])] }));
    expect(sync.getDeckSyncStatus('d')).toBe('synced');
  });
});
