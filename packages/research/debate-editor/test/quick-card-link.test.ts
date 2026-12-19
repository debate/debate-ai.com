import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  QUICK_CARDS_PAGE_HREF,
  QUICK_CARD_LINK_PARAM,
  buildQuickCardOpenHref,
  readLinkedQuickCardId,
  searchWithoutQuickCardLink,
} from '../src/editor/quick-card-page-link';
import {
  MISSING_QUICK_CARD_MESSAGE,
  openLinkedQuickCard,
  openQuickCardFromLocation,
  type QuickCardLinkDeps,
} from '../src/editor/quick-card-link-open';
import { QuickCardsStore, buildQuickCard, type QuickCard } from '../src/editor/quick-cards-store';

const mocks = vi.hoisted(() => ({
  cards: [] as { id: string }[],
  ready: vi.fn(async () => {}),
  open: vi.fn(async (_opts: { selectId?: string }) => {}),
  postNotice: vi.fn(),
  notices: new Set<string>(),
  listeners: new Set<() => void>(),
}));

vi.mock('../src/editor/quick-cards-manage-ui.js', () => ({ quickCardsManageUI: { open: mocks.open } }));
vi.mock('../src/editor/status-notices.js', () => ({
  postNotice: (input: { key?: string }) => {
    if (input.key) mocks.notices.add(input.key);
    mocks.postNotice(input);
  },
  hasNotice: (key: string) => mocks.notices.has(key),
  clearNotice: (key: string) => void mocks.notices.delete(key),
}));
vi.mock('../src/editor/quick-cards-store.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/editor/quick-cards-store')>();
  return {
    ...actual,
    quickCardsStore: {
      ready: mocks.ready,
      list: () => mocks.cards,
      subscribe: (fn: () => void) => {
        mocks.listeners.add(fn);
        return () => void mocks.listeners.delete(fn);
      },
    },
  };
});

function card(id: string): QuickCard {
  return buildQuickCard({
    id,
    name: `Card ${id}`,
    tags: [],
    contentJson: { type: 'text' },
    plainText: 'Body.',
    sourceName: 'aff.cmir',
  });
}

function deps(over: Partial<QuickCardLinkDeps> = {}): QuickCardLinkDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    ready: over.ready ?? (async () => void calls.push('ready')),
    has: over.has ?? ((id) => id === 'qc-1'),
    open: over.open ?? (async (id) => void calls.push(`open:${id}`)),
    notify: over.notify ?? ((message) => void calls.push(`notify:${message}`)),
    ...(over.watch ? { watch: over.watch } : {}),
  };
}

/** A hand-driven library-change feed for the late-arrival watch. */
function feed(waiting = true) {
  const listeners = new Set<() => void>();
  const state = { waiting, cleared: 0 };
  return {
    state,
    listeners,
    change: () => [...listeners].forEach((fn) => fn()),
    watch: {
      subscribe: (fn: () => void) => {
        listeners.add(fn);
        return () => void listeners.delete(fn);
      },
      stillWaiting: () => state.waiting,
      clear: () => void state.cleared++,
    },
  };
}

async function flush() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

beforeEach(() => {
  mocks.cards = [];
  mocks.ready.mockClear();
  mocks.open.mockClear();
  mocks.postNotice.mockClear();
  mocks.notices.clear();
  mocks.listeners.clear();
  window.history.replaceState(null, '', '/reason-editor');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('buildQuickCardOpenHref', () => {
  it('links a card id to the editor page, encoded', () => {
    expect(buildQuickCardOpenHref('qc-1')).toBe('/reason-editor?quickCard=qc-1');
    expect(buildQuickCardOpenHref('my card & co')).toBe('/reason-editor?quickCard=my%20card%20%26%20co');
    expect(buildQuickCardOpenHref(' qc-2 ')).toBe('/reason-editor?quickCard=qc-2');
  });

  it('falls back to the page for a blank id', () => {
    for (const id of ['', '   ', null, undefined]) expect(buildQuickCardOpenHref(id)).toBe(QUICK_CARDS_PAGE_HREF);
  });

  it('round-trips through readLinkedQuickCardId', () => {
    for (const id of ['qc-1', 'my card & co', 'q/1?x=#']) {
      const href = buildQuickCardOpenHref(id);
      expect(readLinkedQuickCardId(href.slice(href.indexOf('?')))).toBe(id);
    }
  });
});

describe('readLinkedQuickCardId', () => {
  it('reads the param among others', () => {
    expect(readLinkedQuickCardId(`?doc=notes&${QUICK_CARD_LINK_PARAM}=qc-1`)).toBe('qc-1');
  });

  it('returns null without the param or with a blank one', () => {
    for (const search of ['', null, undefined, '?doc=notes', '?quickCard=', '?quickCard=%20%20']) {
      expect(readLinkedQuickCardId(search)).toBeNull();
    }
  });
});

describe('searchWithoutQuickCardLink', () => {
  it('drops only the link param', () => {
    expect(searchWithoutQuickCardLink('?doc=notes&quickCard=qc-1&share=7')).toBe('?doc=notes&share=7');
    expect(searchWithoutQuickCardLink('?quickCard=qc-1')).toBe('');
  });

  it('returns null when there is nothing to drop', () => {
    expect(searchWithoutQuickCardLink('?doc=notes')).toBeNull();
    expect(searchWithoutQuickCardLink('')).toBeNull();
    expect(searchWithoutQuickCardLink(null)).toBeNull();
  });
});

describe('openLinkedQuickCard', () => {
  it('waits for the library, then opens the linked card', async () => {
    const d = deps();
    expect(await openLinkedQuickCard(' qc-1 ', d)).toBe('opened');
    expect(d.calls).toEqual(['ready', 'open:qc-1']);
  });

  it('says so when the card is not on this device, and opens nothing', async () => {
    const d = deps();
    expect(await openLinkedQuickCard('qc-9', d)).toBe('missing');
    expect(d.calls).toEqual(['ready', `notify:${MISSING_QUICK_CARD_MESSAGE}`]);
  });

  it('does nothing for a blank id', async () => {
    const d = deps();
    for (const id of [null, '', '  ']) expect(await openLinkedQuickCard(id, d)).toBe('none');
    expect(d.calls).toEqual([]);
  });

  it('still looks the card up when the library load fails', async () => {
    const d = deps({ ready: async () => Promise.reject(new Error('offline')) });
    expect(await openLinkedQuickCard('qc-1', d)).toBe('opened');
    expect(d.calls).toEqual(['open:qc-1']);
  });

  it('checks for the card only after the library is ready', async () => {
    let loaded = false;
    const d = deps({
      ready: async () => {
        await Promise.resolve();
        loaded = true;
      },
      has: () => loaded,
    });
    expect(await openLinkedQuickCard('qc-1', d)).toBe('opened');
  });
});

describe('openLinkedQuickCard — a card that arrives later', () => {
  it('opens it once, on the change that brings it in, and clears the notice', async () => {
    let present = false;
    const f = feed();
    const d = deps({ has: () => present, watch: f.watch });
    expect(await openLinkedQuickCard('qc-1', d)).toBe('missing');
    expect(f.listeners.size).toBe(1);
    f.change();
    await flush();
    expect(d.calls).not.toContain('open:qc-1');
    present = true;
    f.change();
    await flush();
    expect(d.calls.filter((c) => c === 'open:qc-1')).toHaveLength(1);
    expect(f.state.cleared).toBe(1);
    expect(f.listeners.size).toBe(0);
    f.change();
    await flush();
    expect(d.calls.filter((c) => c === 'open:qc-1')).toHaveLength(1);
  });

  it('stops without opening once the notice was dismissed', async () => {
    let present = false;
    const f = feed();
    const d = deps({ has: () => present, watch: f.watch });
    await openLinkedQuickCard('qc-1', d);
    f.state.waiting = false;
    present = true;
    f.change();
    await flush();
    expect(d.calls).not.toContain('open:qc-1');
    expect(f.state.cleared).toBe(0);
    expect(f.listeners.size).toBe(0);
  });

  it('does not watch when the card was there from the start', async () => {
    const f = feed();
    const d = deps({ watch: f.watch });
    expect(await openLinkedQuickCard('qc-1', d)).toBe('opened');
    expect(f.listeners.size).toBe(0);
  });

  it('swallows a late open that fails, and still stops watching', async () => {
    let present = false;
    const f = feed();
    const d = deps({ has: () => present, open: async () => Promise.reject(new Error('gone')), watch: f.watch });
    await openLinkedQuickCard('qc-1', d);
    present = true;
    f.change();
    await flush();
    expect(f.state.cleared).toBe(1);
    expect(f.listeners.size).toBe(0);
  });

  it('handles a subscribe that reports at once', async () => {
    let unsubscribed = false;
    const d = deps({
      has: (() => {
        let calls = 0;
        return () => ++calls > 1;
      })(),
      watch: {
        subscribe: (fn) => {
          fn();
          return () => void (unsubscribed = true);
        },
        stillWaiting: () => true,
        clear: () => {},
      },
    });
    expect(await openLinkedQuickCard('qc-1', d)).toBe('missing');
    await flush();
    expect(d.calls).toContain('open:qc-1');
    expect(unsubscribed).toBe(true);
  });
});

describe('openQuickCardFromLocation', () => {
  it('opens the linked card in the manage overlay and drops the param, keeping the rest', async () => {
    mocks.cards = [{ id: 'qc-1' }];
    window.history.replaceState(null, '', '/reason-editor?doc=notes&quickCard=qc-1#top');
    expect(await openQuickCardFromLocation()).toBe('opened');
    expect(mocks.ready).toHaveBeenCalledTimes(1);
    expect(mocks.open).toHaveBeenCalledWith({ selectId: 'qc-1' });
    expect(mocks.postNotice).not.toHaveBeenCalled();
    expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe('/reason-editor?doc=notes#top');
  });

  it('posts a notice for a card this device lacks and still drops the param', async () => {
    window.history.replaceState(null, '', '/reason-editor?quickCard=qc-9');
    expect(await openQuickCardFromLocation()).toBe('missing');
    expect(mocks.open).not.toHaveBeenCalled();
    expect(mocks.postNotice).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'info', title: 'Quick card not found', body: MISSING_QUICK_CARD_MESSAGE }),
    );
    expect(window.location.search).toBe('');
  });

  it('opens a card that arrives after the notice, and withdraws the notice', async () => {
    window.history.replaceState(null, '', '/reason-editor?quickCard=qc-9');
    expect(await openQuickCardFromLocation()).toBe('missing');
    expect(mocks.notices.has('quick-card-link:qc-9')).toBe(true);
    mocks.cards = [{ id: 'qc-9' }];
    mocks.listeners.forEach((fn) => fn());
    await flush();
    expect(mocks.open).toHaveBeenCalledWith({ selectId: 'qc-9' });
    expect(mocks.notices.has('quick-card-link:qc-9')).toBe(false);
    expect(mocks.listeners.size).toBe(0);
  });

  it('leaves a late card closed once its notice was dismissed', async () => {
    window.history.replaceState(null, '', '/reason-editor?quickCard=qc-9');
    await openQuickCardFromLocation();
    mocks.notices.delete('quick-card-link:qc-9');
    mocks.cards = [{ id: 'qc-9' }];
    mocks.listeners.forEach((fn) => fn());
    await flush();
    expect(mocks.open).not.toHaveBeenCalled();
    expect(mocks.listeners.size).toBe(0);
  });

  it('does nothing without the param', async () => {
    window.history.replaceState(null, '', '/reason-editor?doc=notes');
    expect(await openQuickCardFromLocation()).toBe('none');
    expect(mocks.ready).not.toHaveBeenCalled();
    expect(mocks.open).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?doc=notes');
  });
});

describe('QuickCardsStore.ready', () => {
  it('resolves only after the account merge, so a card that arrives with it is found', async () => {
    localStorage.clear();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        await gate;
        return { ok: true, status: 200, json: async () => [card('remote-1')] };
      }),
    );
    const store = new QuickCardsStore();
    void store.init();
    let ready = false;
    const waiting = store.ready().then(() => (ready = true));
    await Promise.resolve();
    expect(ready).toBe(false);
    release();
    await waiting;
    expect(store.list().map((c) => c.id)).toContain('remote-1');
  });

  it('starts the load itself when nothing has, and returns the same promise as init', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401 })));
    const store = new QuickCardsStore();
    const first = store.ready();
    expect(store.init()).toBe(first);
    await first;
    expect(store.list()).toEqual([]);
  });
});
