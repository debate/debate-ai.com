/**
 * Quick cards across page loads and devices, against a fake account: the copy
 * edited last wins, unsent edits and deletes are sent again on the next load,
 * and a card deleted on another device isn't pushed back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { planQuickCardMerge } from '../src/editor/quick-cards-merge';
import { QuickCardsStore, buildQuickCard, type QuickCard } from '../src/editor/quick-cards-store';

const PENDING_KEY = 'quickCards:pendingAccountDeletes';

function card(id: string, updatedAt = 1000, name = id): QuickCard {
  const built = buildQuickCard({ id, name, tags: [], contentJson: {}, plainText: name, sourceName: '', createdAt: 1 });
  return { ...built, updatedAt };
}

/** The account side: what `/api/quick-cards` holds and how it answers. */
const account = {
  id: 'alex' as string | null,
  cards: new Map<string, QuickCard>(),
  /** Verbs that answer 503. */
  down: new Set<string>(),
  calls: [] as string[],
  /** Awaited before each answer, to hold a request open. */
  gate: undefined as ((call: string) => Promise<void> | undefined) | undefined,
};

function put(...cards: QuickCard[]): void {
  for (const c of cards) account.cards.set(c.id, c);
}

beforeEach(() => {
  localStorage.clear();
  Object.assign(account, { id: 'alex', cards: new Map(), down: new Set(), calls: [], gate: undefined });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const id = url === '/api/quick-cards' ? null : decodeURIComponent(url.split('/').pop()!);
    const call = id === null ? method : `${method} ${id}`;
    account.calls.push(call);
    await account.gate?.(call);
    if (account.down.has(method)) return Response.json({ error: 'busy' }, { status: 503 });
    if (!account.id) return Response.json({ error: 'Sign in.' }, { status: 401 });
    if (method === 'GET') {
      return Response.json([...account.cards.values()], { headers: { 'X-Account-Id': account.id } });
    }
    if (method === 'PUT') {
      const { card: incoming } = JSON.parse(String(init!.body)) as { card: QuickCard };
      const current = account.cards.get(incoming.id);
      if (current && current.updatedAt > incoming.updatedAt) return Response.json({ current }, { status: 409 });
      account.cards.set(incoming.id, incoming);
    } else if (id === null) account.cards.clear();
    else account.cards.delete(id);
    return Response.json({ success: true });
  });
});

afterEach(() => vi.unstubAllGlobals());

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

/** Opens the editor in a browser whose saved library is `local`. */
async function openPage(local: QuickCard[]): Promise<QuickCardsStore> {
  localStorage.removeItem('pmd-quick-cards:migrated-to-idb');
  localStorage.setItem('pmd-quick-cards', JSON.stringify(local));
  account.calls = [];
  const store = new QuickCardsStore();
  await store.init();
  await settle();
  return store;
}

const ids = (store: QuickCardsStore) => store.list().map((c) => c.id).sort();
const pending = () => localStorage.getItem(PENDING_KEY);

describe('a card edited on both sides', () => {
  it('takes a newer edit made on another device', async () => {
    put(card('a', 2000, 'edited elsewhere'));
    const store = await openPage([card('a', 1000, 'old')]);
    expect(store.byId('a')?.name).toBe('edited elsewhere');
    expect(account.calls).toEqual(['GET']);
  });

  it('sends an edit whose save failed on the next load', async () => {
    const store = await openPage([card('a')]);
    account.down.add('PUT');
    await store.upsert(card('a', 2000, 'edited offline'));
    await settle();
    expect(account.cards.get('a')?.name).toBe('a');

    account.down.clear();
    await openPage(store.list());
    expect(account.cards.get('a')?.name).toBe('edited offline');
  });

  it('sends nothing when both copies match', async () => {
    put(card('a'));
    await openPage([card('a')]);
    expect(account.calls).toEqual(['GET']);
  });
});

describe('a card deleted here', () => {
  it('stays deleted when the account refused the delete, which is sent again', async () => {
    const store = await openPage([card('a'), card('b')]);
    account.down.add('DELETE');
    await store.remove('a');
    await settle();
    expect(account.cards.has('a')).toBe(true);

    account.down.clear();
    const next = await openPage(store.list());
    expect(ids(next)).toEqual(['b']);
    expect([...account.cards.keys()]).toEqual(['b']);
    expect(pending()).toBeNull();
  });

  it('stays deleted when the account could not be loaded at the time', async () => {
    await openPage([card('a')]);
    account.down.add('GET');
    const store = await openPage([card('a')]);
    await store.remove('a');

    account.down.clear();
    expect(ids(await openPage([]))).toEqual([]);
    expect(account.cards.size).toBe(0);
  });

  it('stays deleted when it was deleted while the account was still answering', async () => {
    await openPage([card('a')]);
    let answer!: () => void;
    account.gate = (call) => (call === 'GET' ? new Promise((resolve) => (answer = resolve)) : undefined);
    localStorage.removeItem('pmd-quick-cards:migrated-to-idb');
    const store = new QuickCardsStore();
    const merging = store.init();
    await settle();
    await store.remove('a');
    answer();
    await merging;
    await settle();
    expect(store.list()).toEqual([]);
    expect(account.cards.size).toBe(0);
  });

  it('comes back when another device edited it after the delete', async () => {
    const store = await openPage([card('a')]);
    account.down.add('DELETE');
    await store.remove('a');
    put(card('a', Date.now() + 60_000, 'still wanted'));

    account.down.clear();
    const next = await openPage([]);
    expect(next.byId('a')?.name).toBe('still wanted');
    expect(pending()).toBeNull();
  });

  it("never deletes another account's card", async () => {
    const store = await openPage([card('a')]);
    account.down.add('DELETE');
    await store.remove('a');
    await settle();

    account.down.clear();
    account.id = 'sam';
    expect(ids(await openPage([]))).toEqual(['a']);
    expect(account.cards.has('a')).toBe(true);
    expect(pending()).not.toBeNull();
  });

  it('is not recorded while signed out', async () => {
    await openPage([card('a')]);
    account.id = null;
    const store = await openPage([card('a')]);
    await store.remove('a');
    expect(pending()).toBeNull();
  });

  it('retries a failed clear card by card', async () => {
    const store = await openPage([card('a'), card('b')]);
    account.down.add('DELETE');
    await store.clear();
    await settle();

    account.down.clear();
    expect(ids(await openPage([]))).toEqual([]);
    expect(account.calls).toEqual(['GET', 'DELETE a', 'DELETE b']);
    expect(account.cards.size).toBe(0);
  });

  it('is kept when a backup brings it back, even if that save fails', async () => {
    const store = await openPage([card('a')]);
    await store.remove('a');
    await settle();
    account.down.add('PUT');
    await store.importMany([card('a')]);
    await settle();

    account.down.clear();
    expect(ids(await openPage(store.list()))).toEqual(['a']);
    expect(account.cards.has('a')).toBe(true);
  });
});

describe('a card deleted on another device', () => {
  it('is dropped here instead of being pushed back', async () => {
    await openPage([card('a'), card('b')]);
    account.cards.delete('a');
    expect(ids(await openPage([card('a'), card('b')]))).toEqual(['b']);
    expect(account.calls).toEqual(['GET']);
  });

  it('is dropped too when it was saved after this page loaded', async () => {
    const store = await openPage([]);
    await store.upsert(card('a'));
    await settle();
    account.cards.delete('a');
    expect(ids(await openPage(store.list()))).toEqual([]);
  });

  it('is kept when it was edited here since', async () => {
    await openPage([card('a')]);
    account.cards.delete('a');
    expect(ids(await openPage([card('a', 2000)]))).toEqual(['a']);
    expect(account.cards.has('a')).toBe(true);
  });
});

describe('the order account writes land in', () => {
  /** Holds the first call matching `held` open until released. */
  function hold(held: string): () => void {
    let release!: () => void;
    const wait = new Promise<void>((resolve) => (release = resolve));
    account.gate = (call) => (call === held ? wait : undefined);
    return release;
  }

  it('sends a delete only after the save before it', async () => {
    const store = await openPage([]);
    const release = hold('PUT a');
    await store.upsert(card('a'));
    await store.remove('a');
    await settle();
    expect(account.calls).toEqual(['GET', 'PUT a']);
    release();
    await settle();
    expect(account.cards.size).toBe(0);
    expect(pending()).toBeNull();
  });

  it('keeps a card added back after its first save landed late', async () => {
    const store = await openPage([]);
    const release = hold('PUT a');
    await store.upsert(card('a'));
    await store.remove('a');
    release();
    await settle();
    account.down.add('PUT');
    await store.importMany([card('a')]);
    await settle();

    account.down.clear();
    expect(ids(await openPage(store.list()))).toEqual(['a']);
  });

  it('holds a new card back until a clear before it is done', async () => {
    const store = await openPage([card('a')]);
    const release = hold('DELETE');
    await store.clear();
    await store.upsert(card('new'));
    release();
    await settle();
    expect([...account.cards.keys()]).toEqual(['new']);
  });

  it("doesn't bring a deleted card back when its save turns out to be stale", async () => {
    const store = await openPage([card('a')]);
    put(card('a', 5000, 'newer elsewhere'));
    const release = hold('PUT a');
    await store.upsert(card('a', 2000));
    await store.remove('a');
    release();
    await settle();
    expect(store.list()).toEqual([]);
  });
});

describe('planQuickCardMerge', () => {
  it('returns the same array when nothing changes here', () => {
    const local = [card('a'), card('mine')];
    const plan = planQuickCardMerge({
      local,
      remote: [card('a')],
      heldAtStart: new Set(['a', 'mine']),
      pendingDeletes: new Map([['gone', undefined]]),
      deletedElsewhere: new Set(),
    });
    expect(plan.cards).toBe(local);
    expect(plan.push.map((c) => c.id)).toEqual(['mine']);
    expect(plan.settledDeletes).toEqual(['gone']);
  });

  it("doesn't adopt a card another tab deleted while the account was answering", () => {
    const plan = planQuickCardMerge({
      local: [],
      remote: [card('a')],
      heldAtStart: new Set(['a']),
      pendingDeletes: new Map(),
      deletedElsewhere: new Set(),
    });
    expect(plan.cards).toEqual([]);
  });
});
