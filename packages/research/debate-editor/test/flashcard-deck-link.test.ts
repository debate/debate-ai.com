/**
 * `?flashcardDeck=<id>` links from Settings → More saved work → Flashcard
 * decks → Manage: the link helpers, the open / missing / blank / failed-load
 * paths, the location wiring (with the deck sync, store, overlay and notices
 * mocked), `LearnDecksSync.ready()` waiting for the account merge, and the
 * Decks section landing on the linked deck.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  FLASHCARD_DECKS_PAGE_HREF,
  FLASHCARD_DECK_LINK_PARAM,
  buildFlashcardDeckOpenHref,
  readLinkedFlashcardDeckId,
  searchWithoutFlashcardDeckLink,
} from '../src/editor/flashcard-deck-link';
import {
  FLASHCARD_DECK_READY_TIMEOUT_MS,
  MISSING_FLASHCARD_DECK_MESSAGE,
  openFlashcardDeckFromLocation,
  openLinkedFlashcardDeck,
  type FlashcardDeckLinkDeps,
} from '../src/editor/flashcard-deck-link-open';
import { LearnStore } from '../src/editor/learn-store';
import { LearnDecksSync } from '../src/editor/learn-decks-sync';
import { buildDeckManageSection } from '../src/editor/learn-deck-manage-ui';

const mocks = vi.hoisted(() => ({
  decks: [] as { deckId: string }[],
  ready: vi.fn(async () => {}),
  openAt: vi.fn((_id: string) => {}),
  postNotice: vi.fn(),
  notices: new Set<string>(),
  listeners: new Set<() => void>(),
}));

vi.mock('../src/editor/learn-decks-sync.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/editor/learn-decks-sync')>();
  return { ...actual, learnDecksSync: { ready: mocks.ready } };
});
vi.mock('../src/editor/learn-store-host.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/editor/learn-store-host')>();
  return {
    ...actual,
    learnStore: {
      listDecks: () => mocks.decks,
      subscribe: (fn: () => void) => {
        mocks.listeners.add(fn);
        return () => void mocks.listeners.delete(fn);
      },
    },
  };
});
vi.mock('../src/editor/learn-deck-manage-ui.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/editor/learn-deck-manage-ui')>();
  return { ...actual, openDeckManageAt: mocks.openAt };
});
vi.mock('../src/editor/status-notices.js', () => ({
  postNotice: (input: { key?: string }) => {
    if (input.key) mocks.notices.add(input.key);
    mocks.postNotice(input);
  },
  hasNotice: (key: string) => mocks.notices.has(key),
  clearNotice: (key: string) => void mocks.notices.delete(key),
}));

/** Tells every Learn store subscriber that the store changed. */
function storeChanged() {
  for (const fn of [...mocks.listeners]) fn();
}

function deps(over: Partial<FlashcardDeckLinkDeps> = {}): FlashcardDeckLinkDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    ready: over.ready ?? (async () => void calls.push('ready')),
    has: over.has ?? ((id) => id === 'deck-1'),
    open: over.open ?? ((id) => void calls.push(`open:${id}`)),
    notify: over.notify ?? ((message) => void calls.push(`notify:${message}`)),
  };
}

beforeEach(() => {
  mocks.decks = [];
  mocks.ready.mockReset();
  mocks.ready.mockImplementation(async () => {});
  mocks.openAt.mockClear();
  mocks.postNotice.mockClear();
  mocks.notices.clear();
  mocks.listeners.clear();
  window.history.replaceState(null, '', '/reason-editor');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('buildFlashcardDeckOpenHref', () => {
  it('links a deck id to the editor page, encoded', () => {
    expect(buildFlashcardDeckOpenHref('deck-1')).toBe('/reason-editor?flashcardDeck=deck-1');
    expect(buildFlashcardDeckOpenHref('deck & co')).toBe('/reason-editor?flashcardDeck=deck%20%26%20co');
    expect(buildFlashcardDeckOpenHref(' deck-2 ')).toBe('/reason-editor?flashcardDeck=deck-2');
  });

  it('falls back to the page for a blank id', () => {
    for (const id of ['', '   ', null, undefined]) {
      expect(buildFlashcardDeckOpenHref(id)).toBe(FLASHCARD_DECKS_PAGE_HREF);
    }
  });

  it('round-trips through readLinkedFlashcardDeckId', () => {
    for (const id of ['deck-1', 'deck & co', 'd/1?x=#']) {
      const href = buildFlashcardDeckOpenHref(id);
      expect(readLinkedFlashcardDeckId(href.slice(href.indexOf('?')))).toBe(id);
    }
  });
});

describe('readLinkedFlashcardDeckId', () => {
  it('reads the param among others', () => {
    expect(readLinkedFlashcardDeckId(`?doc=notes&${FLASHCARD_DECK_LINK_PARAM}=deck-1`)).toBe('deck-1');
  });

  it('returns null without the param or with a blank one', () => {
    for (const search of ['', null, undefined, '?doc=notes', '?flashcardDeck=', '?flashcardDeck=%20']) {
      expect(readLinkedFlashcardDeckId(search)).toBeNull();
    }
  });
});

describe('searchWithoutFlashcardDeckLink', () => {
  it('drops only the link param', () => {
    expect(searchWithoutFlashcardDeckLink('?doc=notes&flashcardDeck=deck-1&quickCard=q')).toBe('?doc=notes&quickCard=q');
    expect(searchWithoutFlashcardDeckLink('?flashcardDeck=deck-1')).toBe('');
  });

  it('returns null when there is nothing to drop', () => {
    expect(searchWithoutFlashcardDeckLink('?doc=notes')).toBeNull();
    expect(searchWithoutFlashcardDeckLink('')).toBeNull();
    expect(searchWithoutFlashcardDeckLink(null)).toBeNull();
  });
});

describe('openLinkedFlashcardDeck', () => {
  it('waits for the decks, then opens the linked one', async () => {
    const d = deps();
    expect(await openLinkedFlashcardDeck(' deck-1 ', d)).toBe('opened');
    expect(d.calls).toEqual(['ready', 'open:deck-1']);
  });

  it('says so when the deck is not on this device, and opens nothing', async () => {
    const d = deps();
    expect(await openLinkedFlashcardDeck('deck-9', d)).toBe('missing');
    expect(d.calls).toEqual(['ready', `notify:${MISSING_FLASHCARD_DECK_MESSAGE}`]);
  });

  it('does nothing for a blank id', async () => {
    const d = deps();
    for (const id of [null, '', '  ']) expect(await openLinkedFlashcardDeck(id, d)).toBe('none');
    expect(d.calls).toEqual([]);
  });

  it('still looks the deck up when the merge fails', async () => {
    const d = deps({ ready: async () => Promise.reject(new Error('offline')) });
    expect(await openLinkedFlashcardDeck('deck-1', d)).toBe('opened');
    expect(d.calls).toEqual(['open:deck-1']);
  });
});

describe('openFlashcardDeckFromLocation', () => {
  it('opens the Decks overlay on the linked deck and drops the param, keeping the rest', async () => {
    mocks.decks = [{ deckId: 'deck-1' }];
    window.history.replaceState(null, '', '/reason-editor?doc=notes&flashcardDeck=deck-1#top');
    expect(await openFlashcardDeckFromLocation()).toBe('opened');
    expect(mocks.ready).toHaveBeenCalledTimes(1);
    expect(mocks.openAt).toHaveBeenCalledWith('deck-1');
    expect(mocks.postNotice).not.toHaveBeenCalled();
    expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe('/reason-editor?doc=notes#top');
  });

  it('posts a notice for a deck this device lacks and still drops the param', async () => {
    window.history.replaceState(null, '', '/reason-editor?flashcardDeck=deck-9');
    expect(await openFlashcardDeckFromLocation()).toBe('missing');
    expect(mocks.openAt).not.toHaveBeenCalled();
    expect(mocks.postNotice).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'info', title: 'Flashcard deck not found', body: MISSING_FLASHCARD_DECK_MESSAGE }),
    );
    expect(window.location.search).toBe('');
  });

  it('acts on what this device has once the merge has taken too long', async () => {
    vi.useFakeTimers();
    mocks.ready.mockImplementation(() => new Promise<void>(() => {}));
    mocks.decks = [{ deckId: 'deck-1' }];
    window.history.replaceState(null, '', '/reason-editor?flashcardDeck=deck-1');
    const outcome = openFlashcardDeckFromLocation();
    await vi.advanceTimersByTimeAsync(FLASHCARD_DECK_READY_TIMEOUT_MS);
    expect(await outcome).toBe('opened');
    expect(mocks.openAt).toHaveBeenCalledWith('deck-1');
  });

  it('opens a deck that arrives after the notice, once, and withdraws the notice', async () => {
    window.history.replaceState(null, '', '/reason-editor?flashcardDeck=deck-1');
    expect(await openFlashcardDeckFromLocation()).toBe('missing');
    expect(mocks.notices.has('flashcard-deck-link:deck-1')).toBe(true);
    storeChanged();
    expect(mocks.openAt).not.toHaveBeenCalled();
    mocks.decks.push({ deckId: 'deck-1' });
    storeChanged();
    expect(mocks.openAt).toHaveBeenCalledTimes(1);
    expect(mocks.openAt).toHaveBeenCalledWith('deck-1');
    expect(mocks.notices.has('flashcard-deck-link:deck-1')).toBe(false);
    expect(mocks.listeners.size).toBe(0);
    storeChanged();
    expect(mocks.openAt).toHaveBeenCalledTimes(1);
  });

  it('leaves a late deck closed once its notice was dismissed', async () => {
    window.history.replaceState(null, '', '/reason-editor?flashcardDeck=deck-1');
    await openFlashcardDeckFromLocation();
    mocks.notices.delete('flashcard-deck-link:deck-1');
    mocks.decks.push({ deckId: 'deck-1' });
    storeChanged();
    expect(mocks.openAt).not.toHaveBeenCalled();
    expect(mocks.listeners.size).toBe(0);
  });

  it('opens a deck the merge brings in after the wait gave up', async () => {
    vi.useFakeTimers();
    let finish!: () => void;
    mocks.ready.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    window.history.replaceState(null, '', '/reason-editor?flashcardDeck=deck-1');
    const outcome = openFlashcardDeckFromLocation();
    await vi.advanceTimersByTimeAsync(FLASHCARD_DECK_READY_TIMEOUT_MS);
    expect(await outcome).toBe('missing');
    mocks.decks.push({ deckId: 'deck-1' });
    finish();
    storeChanged();
    expect(mocks.openAt).toHaveBeenCalledWith('deck-1');
    expect(mocks.notices.size).toBe(0);
  });

  it('does nothing without the param', async () => {
    window.history.replaceState(null, '', '/reason-editor?doc=notes');
    expect(await openFlashcardDeckFromLocation()).toBe('none');
    expect(mocks.ready).not.toHaveBeenCalled();
    expect(mocks.openAt).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?doc=notes');
  });
});

describe('LearnDecksSync.ready', () => {
  it('resolves only after the account merge, so a deck that arrives with it is found', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        if ((init?.method ?? 'GET') === 'GET') {
          await gate;
          return {
            ok: true,
            status: 200,
            headers: new Headers(),
            json: async () => [{ deckId: 'remote-1', name: 'Topicality', cardIds: [], createdAt: '2026-01-01T00:00:00.000Z' }],
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      }),
    );
    const store = new LearnStore();
    const sync = new LearnDecksSync(store);
    let ready = false;
    const waiting = sync.ready().then(() => (ready = true));
    void sync.init();
    await Promise.resolve();
    expect(ready).toBe(false);
    release();
    await waiting;
    expect(store.listDecks().map((d) => d.deckId)).toContain('remote-1');
  });

  it('returns the first call’s promise from a second init(), and resolves ready() when signed out', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401 })));
    const sync = new LearnDecksSync(new LearnStore());
    const first = sync.init();
    expect(sync.init()).toBe(first);
    await first;
    await expect(sync.ready()).resolves.toBeUndefined();
    expect(sync.isSynced()).toBe(false);
  });
});

describe('buildDeckManageSection linkedDeckId', () => {
  function storeWithDecks(): LearnStore {
    const store = new LearnStore();
    store.createDeck('Topicality', 'deck-t', '2026-01-01T00:00:00.000Z');
    store.createDeck('Econ terms', 'deck-e', '2026-01-01T00:00:00.000Z');
    return store;
  }

  it('outlines, marks and expands only the linked deck, and scrolls it into view once on the page', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401 })));
    const scroll = vi.fn();
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scroll;
    try {
      const store = storeWithDecks();
      const sync = new LearnDecksSync(store);
      const { element, destroy } = buildDeckManageSection({ store, sync, linkedDeckId: ' deck-t ' });
      // Not on the page yet: nothing to scroll.
      expect(scroll).not.toHaveBeenCalled();
      document.body.appendChild(element);
      await sync.init();
      await Promise.resolve();

      const rows = [...element.querySelectorAll<HTMLElement>('.pmd-deck-manage-row')];
      const linked = rows.find((r) => r.querySelector('.pmd-deck-manage-name')?.textContent === 'Topicality')!;
      const other = rows.find((r) => r.querySelector('.pmd-deck-manage-name')?.textContent === 'Econ terms')!;
      expect(linked.getAttribute('aria-current')).toBe('true');
      expect(linked.classList.contains('pmd-deck-manage-row-linked')).toBe(true);
      expect(linked.querySelector('.pmd-deck-manage-cards')).not.toBeNull();
      expect(other.hasAttribute('aria-current')).toBe(false);
      expect(other.querySelector('.pmd-deck-manage-cards')).toBeNull();
      expect(scroll).toHaveBeenCalledTimes(1);

      // A later change re-renders without scrolling again.
      store.renameDeck('deck-e', 'Econ');
      expect(scroll).toHaveBeenCalledTimes(1);
      destroy();
    } finally {
      HTMLElement.prototype.scrollIntoView = original;
    }
  });

  it('marks nothing without a link, or for a deck that is not there', () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401 })));
    for (const linkedDeckId of [undefined, null, '', 'deck-missing']) {
      const store = storeWithDecks();
      const { element, destroy } = buildDeckManageSection({ store, sync: new LearnDecksSync(store), linkedDeckId });
      expect(element.querySelector('[aria-current]')).toBeNull();
      expect(element.querySelector('.pmd-deck-manage-cards')).toBeNull();
      destroy();
    }
  });
});
