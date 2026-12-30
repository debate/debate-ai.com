/**
 * Flashcards across page loads and devices, on the store the app really uses
 * (`createLearnMirror` over `BrowserHost`) and against a fake account: the copy
 * edited last wins, unsent edits and deletes are sent again on the next load,
 * and a card deleted on another device isn't pushed back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { BrowserHost } from '../src/editor/host/browser-host';
import { LearnCardsSync } from '../src/editor/learn-cards-sync';
import type { CardDef, LearnStore } from '../src/editor/learn-store';
import { createLearnMirror } from '../src/editor/learn-store-host';

const TODAY = '2026-03-14';
const PENDING_KEY = 'learnCards:pendingAccountDeletes';

const card = (id: string, updatedAt = 1000, front = id): CardDef => ({ id, type: 'qa', front, back: 'A', updatedAt });

/** The account side: what `/api/learn-cards` holds and how it answers. */
const account = {
  id: 'alex' as string | null,
  /** False when a stored row couldn't be read: the list is incomplete and unnamed. */
  named: true,
  cards: new Map<string, CardDef>(),
  /** Verbs that answer 503. */
  down: new Set<string>(),
  calls: [] as string[],
  /** Awaited before each answer, to hold a request open. */
  gate: undefined as ((call: string) => Promise<void> | undefined) | undefined,
};

function put(...cards: CardDef[]): void {
  for (const c of cards) account.cards.set(c.id, c);
}

beforeEach(() => {
  localStorage.clear();
  Object.assign(account, { id: 'alex', named: true, cards: new Map(), down: new Set(), calls: [], gate: undefined });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const id = url === '/api/learn-cards' ? null : decodeURIComponent(url.split('/').pop()!);
    const call = id === null ? method : `${method} ${id}`;
    account.calls.push(call);
    await account.gate?.(call);
    if (account.down.has(method)) return Response.json({ error: 'busy' }, { status: 503 });
    if (!account.id) return Response.json({ error: 'Sign in.' }, { status: 401 });
    if (id === null) {
      const headers = account.named ? { 'X-Account-Id': account.id } : undefined;
      return Response.json([...account.cards.values()], { headers });
    }
    if (method === 'PUT') {
      const { card: incoming } = JSON.parse(String(init!.body)) as { card: CardDef };
      const current = account.cards.get(id);
      if (current && (current.updatedAt ?? 0) > (incoming.updatedAt ?? 0)) {
        return Response.json({ current }, { status: 409 });
      }
      account.cards.set(id, incoming);
    } else account.cards.delete(id);
    return Response.json({ success: true });
  });
});

afterEach(() => vi.unstubAllGlobals());

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

/** Opens the editor in this browser, on whatever its storage holds. Doesn't wait for the account. */
async function startPage() {
  account.calls = [];
  const mirror = createLearnMirror(() => new BrowserHost());
  await mirror.load();
  const sync = new LearnCardsSync(mirror.store, () => TODAY);
  return { store: mirror.store, merged: sync.init() };
}

async function openPage(): Promise<LearnStore> {
  const { store, merged } = await startPage();
  await merged;
  await settle();
  return store;
}

/** Puts `cards` in this browser's storage while signed out. */
async function seedBrowser(...cards: CardDef[]): Promise<void> {
  const mirror = createLearnMirror(() => new BrowserHost());
  await mirror.load();
  for (const c of cards) mirror.store.upsertCard(c, TODAY);
  await mirror.settled();
}

const fronts = (store: LearnStore) => store.listCards().map((c) => c.front).sort();

describe('a card edited on both sides', () => {
  it('takes a newer edit made on another device, keeping the schedule here', async () => {
    await seedBrowser(card('a', 1000, 'old'));
    put(card('a', 2000, 'edited elsewhere'));
    const store = await openPage();
    expect(fronts(store)).toEqual(['edited elsewhere']);
    expect(store.getSchedule('a')).toBeDefined();
    expect(account.calls).toEqual(['GET']);
  });

  it('sends an edit whose save failed, on the next page load', async () => {
    put(card('a', 1000, 'old'));
    const store = await openPage();
    account.down.add('PUT');
    store.upsertCard({ id: 'a', type: 'qa', front: 'edited here', back: 'A' }, TODAY);
    await settle();
    expect(account.cards.get('a')?.front).toBe('old');

    account.down.clear();
    expect(fronts(await openPage())).toEqual(['edited here']);
    expect(account.cards.get('a')?.front).toBe('edited here');
  });

  it('sends nothing when only the time differs', async () => {
    await seedBrowser(card('a', 2000, 'same'));
    put(card('a', 1000, 'same'));
    await openPage();
    expect(account.calls).toEqual(['GET']);
  });

  it("doesn't stamp an undated account card as edited now", async () => {
    const { updatedAt: _undated, ...undated } = card('a', 0, 'undated');
    put(undated);
    await openPage();

    put(card('a', 5000, 'edited elsewhere'));
    expect(fronts(await openPage())).toEqual(['edited elsewhere']);
    expect(account.cards.get('a')?.front).toBe('edited elsewhere');
  });
});

describe('a card deleted here', () => {
  it('stays deleted when the account could not be told, and is sent again', async () => {
    put(card('a'), card('b'));
    const store = await openPage();
    account.down.add('DELETE');
    store.deleteCard('a');
    await settle();
    expect(account.cards.has('a')).toBe(true);

    account.down.clear();
    expect(fronts(await openPage())).toEqual(['b']);
    expect([...account.cards.keys()]).toEqual(['b']);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it('stays deleted when the account could not be loaded', async () => {
    put(card('a'));
    await openPage();
    account.down.add('GET');
    (await openPage()).deleteCard('a');
    await settle();
    expect(account.calls).toEqual(['GET']);

    account.down.clear();
    expect(fronts(await openPage())).toEqual([]);
    expect(account.cards.size).toBe(0);
  });

  it('stays deleted when the account was still answering', async () => {
    put(card('a'));
    await openPage();
    let answer!: () => void;
    const held = new Promise<void>((resolve) => (answer = resolve));
    account.gate = (call) => (call === 'GET' ? held : undefined);

    const { store, merged } = await startPage();
    store.deleteCard('a');
    answer();
    await merged;
    await settle();
    expect(fronts(store)).toEqual([]);
    expect(account.cards.size).toBe(0);
  });

  it('comes back when another device edited it after the delete', async () => {
    put(card('a'));
    const store = await openPage();
    account.down.add('DELETE');
    store.deleteCard('a');
    await settle();

    account.down.clear();
    put(card('a', Date.now() + 60_000, 'edited since'));
    expect(fronts(await openPage())).toEqual(['edited since']);
    expect(account.calls).toEqual(['GET']);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("is not deleted from the next person's account", async () => {
    put(card('a'));
    const store = await openPage();
    account.down.add('DELETE');
    store.deleteCard('a');
    await settle();

    account.down.clear();
    account.id = 'sam';
    expect(fronts(await openPage())).toEqual(['a']);
    expect(account.cards.has('a')).toBe(true);
  });

  it('is gone from the account when its first save was still under way', async () => {
    const store = await openPage();
    let saved!: () => void;
    const held = new Promise<void>((resolve) => (saved = resolve));
    account.gate = (call) => (call.startsWith('PUT') ? held : undefined);
    store.upsertCard(card('a'), TODAY);
    store.deleteCard('a');
    saved();
    await settle();
    expect(account.calls).toEqual(['GET', 'PUT a', 'DELETE a']);
    expect(account.cards.size).toBe(0);
  });
});

describe('a card deleted on another device', () => {
  it('is dropped here, not pushed back', async () => {
    put(card('a'), card('b'));
    await openPage();
    account.cards.delete('a');
    expect(fronts(await openPage())).toEqual(['b']);
    expect(account.calls).toEqual(['GET']);
  });

  it('is dropped when it was made here, whose stored time differs from the one sent', async () => {
    const store = await openPage();
    let now = 5000;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now++);
    store.upsertCard({ id: 'a', type: 'qa', front: 'made here', back: 'A' }, TODAY);
    await settle();
    clock.mockRestore();
    expect(store.getCard('a')?.updatedAt).not.toBe(account.cards.get('a')?.updatedAt);

    account.cards.delete('a');
    expect(fronts(await openPage())).toEqual([]);
    expect(account.calls).toEqual(['GET']);
  });

  it('is kept and pushed when it was edited here since', async () => {
    put(card('a'));
    const store = await openPage();
    account.down.add('PUT');
    store.upsertCard({ id: 'a', type: 'qa', front: 'edited here', back: 'A' }, TODAY);
    await settle();

    account.down.clear();
    account.cards.delete('a');
    expect(fronts(await openPage())).toEqual(['edited here']);
    expect(account.cards.get('a')?.front).toBe('edited here');
  });

  it('is kept when the account list may be incomplete', async () => {
    put(card('a'));
    await openPage();
    account.cards.delete('a');
    account.named = false;
    expect(fronts(await openPage())).toEqual(['a']);
  });

  it('is kept when a different account signs in', async () => {
    put(card('a'));
    await openPage();
    account.cards.clear();
    account.id = 'sam';
    expect(fronts(await openPage())).toEqual(['a']);
  });
});
