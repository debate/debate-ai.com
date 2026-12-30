/**
 * `?flashcard=<id>` links from Settings → More saved work → Flashcards →
 * Manage: the link helpers, the open / missing / blank / failed-load paths,
 * the location wiring (with the card sync, store, overlay and notices
 * mocked), `LearnCardsSync.ready()` waiting for the account merge, and the
 * Flashcards manage overlay landing on the linked card.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  FLASHCARDS_PAGE_HREF,
  FLASHCARD_LINK_PARAM,
  buildFlashcardOpenHref,
  readLinkedFlashcardId,
  searchWithoutFlashcardLink,
} from '../src/editor/flashcard-link';
import {
  FLASHCARD_READY_TIMEOUT_MS,
  MISSING_FLASHCARD_MESSAGE,
  openFlashcardFromLocation,
  openLinkedFlashcard,
  type FlashcardLinkDeps,
} from '../src/editor/flashcard-link-open';
import { LearnStore } from '../src/editor/learn-store';
import { LearnCardsSync } from '../src/editor/learn-cards-sync';

const mocks = vi.hoisted(() => ({
  cards: new Set<string>(),
  ready: vi.fn(async () => {}),
  openAt: vi.fn((_id: string) => {}),
  postNotice: vi.fn(),
  notices: new Set<string>(),
  listeners: new Set<() => void>(),
}));

vi.mock('../src/editor/learn-cards-sync.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/editor/learn-cards-sync')>();
  return { ...actual, learnCardsSync: { ready: mocks.ready } };
});
vi.mock('../src/editor/learn-store-host.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/editor/learn-store-host')>();
  return {
    ...actual,
    learnStore: {
      getCard: (id: string) => (mocks.cards.has(id) ? { id } : undefined),
      subscribe: (fn: () => void) => {
        mocks.listeners.add(fn);
        return () => void mocks.listeners.delete(fn);
      },
    },
  };
});
vi.mock('../src/editor/learn-manage-ui.js', () => ({ openLearnManageAt: mocks.openAt }));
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

function deps(over: Partial<FlashcardLinkDeps> = {}): FlashcardLinkDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    ready: over.ready ?? (async () => void calls.push('ready')),
    has: over.has ?? ((id) => id === 'card-1'),
    open: over.open ?? ((id) => void calls.push(`open:${id}`)),
    notify: over.notify ?? ((message) => void calls.push(`notify:${message}`)),
  };
}

beforeEach(() => {
  mocks.cards = new Set();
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
});

describe('buildFlashcardOpenHref', () => {
  it('links a card id to the editor page, encoded', () => {
    expect(buildFlashcardOpenHref('card-1')).toBe('/reason-editor?flashcard=card-1');
    expect(buildFlashcardOpenHref('card & co')).toBe('/reason-editor?flashcard=card%20%26%20co');
    expect(buildFlashcardOpenHref(' card-2 ')).toBe('/reason-editor?flashcard=card-2');
  });

  it('falls back to the page for a blank id', () => {
    for (const id of ['', '   ', null, undefined]) expect(buildFlashcardOpenHref(id)).toBe(FLASHCARDS_PAGE_HREF);
  });

  it('round-trips through readLinkedFlashcardId', () => {
    for (const id of ['card-1', 'card & co', 'c/1?x=#']) {
      const href = buildFlashcardOpenHref(id);
      expect(readLinkedFlashcardId(href.slice(href.indexOf('?')))).toBe(id);
    }
  });
});

describe('readLinkedFlashcardId', () => {
  it('reads the param among others, and not the deck param', () => {
    expect(readLinkedFlashcardId(`?doc=notes&${FLASHCARD_LINK_PARAM}=card-1`)).toBe('card-1');
    expect(readLinkedFlashcardId('?flashcardDeck=deck-1')).toBeNull();
  });

  it('returns null without the param or with a blank one', () => {
    for (const search of ['', null, undefined, '?doc=notes', '?flashcard=', '?flashcard=%20']) {
      expect(readLinkedFlashcardId(search)).toBeNull();
    }
  });
});

describe('searchWithoutFlashcardLink', () => {
  it('drops only the link param', () => {
    expect(searchWithoutFlashcardLink('?doc=notes&flashcard=card-1&flashcardDeck=d')).toBe('?doc=notes&flashcardDeck=d');
    expect(searchWithoutFlashcardLink('?flashcard=card-1')).toBe('');
  });

  it('returns null when there is nothing to drop', () => {
    expect(searchWithoutFlashcardLink('?doc=notes')).toBeNull();
    expect(searchWithoutFlashcardLink('')).toBeNull();
    expect(searchWithoutFlashcardLink(null)).toBeNull();
  });
});

describe('openLinkedFlashcard', () => {
  it('waits for the cards, then opens the linked one', async () => {
    const d = deps();
    expect(await openLinkedFlashcard(' card-1 ', d)).toBe('opened');
    expect(d.calls).toEqual(['ready', 'open:card-1']);
  });

  it('says so when the card is not on this device, and opens nothing', async () => {
    const d = deps();
    expect(await openLinkedFlashcard('card-9', d)).toBe('missing');
    expect(d.calls).toEqual(['ready', `notify:${MISSING_FLASHCARD_MESSAGE}`]);
  });

  it('does nothing for a blank id', async () => {
    const d = deps();
    for (const id of [null, '', '  ']) expect(await openLinkedFlashcard(id, d)).toBe('none');
    expect(d.calls).toEqual([]);
  });

  it('still looks the card up when the merge fails', async () => {
    const d = deps({ ready: async () => Promise.reject(new Error('offline')) });
    expect(await openLinkedFlashcard('card-1', d)).toBe('opened');
    expect(d.calls).toEqual(['open:card-1']);
  });
});

describe('openFlashcardFromLocation', () => {
  it('opens the Flashcards overlay on the linked card and drops the param, keeping the rest', async () => {
    mocks.cards.add('card-1');
    window.history.replaceState(null, '', '/reason-editor?doc=notes&flashcard=card-1#top');
    expect(await openFlashcardFromLocation()).toBe('opened');
    expect(mocks.ready).toHaveBeenCalledTimes(1);
    expect(mocks.openAt).toHaveBeenCalledWith('card-1');
    expect(mocks.postNotice).not.toHaveBeenCalled();
    expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe('/reason-editor?doc=notes#top');
  });

  it('posts a notice for a card this device lacks and still drops the param', async () => {
    window.history.replaceState(null, '', '/reason-editor?flashcard=card-9');
    expect(await openFlashcardFromLocation()).toBe('missing');
    expect(mocks.openAt).not.toHaveBeenCalled();
    expect(mocks.postNotice).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'info', title: 'Flashcard not found', body: MISSING_FLASHCARD_MESSAGE }),
    );
    expect(window.location.search).toBe('');
  });

  it('acts on what this device has once the merge has taken too long', async () => {
    vi.useFakeTimers();
    mocks.ready.mockImplementation(() => new Promise<void>(() => {}));
    mocks.cards.add('card-1');
    window.history.replaceState(null, '', '/reason-editor?flashcard=card-1');
    const outcome = openFlashcardFromLocation();
    await vi.advanceTimersByTimeAsync(FLASHCARD_READY_TIMEOUT_MS);
    expect(await outcome).toBe('opened');
    expect(mocks.openAt).toHaveBeenCalledWith('card-1');
  });

  it('opens a card that arrives after the notice, once, and withdraws the notice', async () => {
    window.history.replaceState(null, '', '/reason-editor?flashcard=card-1');
    expect(await openFlashcardFromLocation()).toBe('missing');
    expect(mocks.notices.has('flashcard-link:card-1')).toBe(true);
    storeChanged();
    expect(mocks.openAt).not.toHaveBeenCalled();
    mocks.cards.add('card-1');
    storeChanged();
    expect(mocks.openAt).toHaveBeenCalledTimes(1);
    expect(mocks.openAt).toHaveBeenCalledWith('card-1');
    expect(mocks.notices.has('flashcard-link:card-1')).toBe(false);
    expect(mocks.listeners.size).toBe(0);
    storeChanged();
    expect(mocks.openAt).toHaveBeenCalledTimes(1);
  });

  it('leaves a late card closed once its notice was dismissed', async () => {
    window.history.replaceState(null, '', '/reason-editor?flashcard=card-1');
    await openFlashcardFromLocation();
    mocks.notices.delete('flashcard-link:card-1');
    mocks.cards.add('card-1');
    storeChanged();
    expect(mocks.openAt).not.toHaveBeenCalled();
    expect(mocks.listeners.size).toBe(0);
  });

  it('opens a card the merge brings in after the wait gave up', async () => {
    vi.useFakeTimers();
    let finish!: () => void;
    mocks.ready.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    window.history.replaceState(null, '', '/reason-editor?flashcard=card-1');
    const outcome = openFlashcardFromLocation();
    await vi.advanceTimersByTimeAsync(FLASHCARD_READY_TIMEOUT_MS);
    expect(await outcome).toBe('missing');
    mocks.cards.add('card-1');
    finish();
    storeChanged();
    expect(mocks.openAt).toHaveBeenCalledWith('card-1');
    expect(mocks.notices.size).toBe(0);
  });

  it('does nothing without the param', async () => {
    window.history.replaceState(null, '', '/reason-editor?doc=notes');
    expect(await openFlashcardFromLocation()).toBe('none');
    expect(mocks.ready).not.toHaveBeenCalled();
    expect(mocks.openAt).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?doc=notes');
  });
});

describe('LearnCardsSync.ready', () => {
  it('resolves only after the account merge, so a card that arrives with it is found', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        if ((init?.method ?? 'GET') === 'GET') {
          await gate;
          return { ok: true, status: 200, headers: new Headers(), json: async () => [{ id: 'remote-1', type: 'qa', front: 'What is fiat?', back: 'Assumed action' }] };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      }),
    );
    const store = new LearnStore();
    const sync = new LearnCardsSync(store, () => '2026-11-30');
    let ready = false;
    const waiting = sync.ready().then(() => (ready = true));
    void sync.init();
    await Promise.resolve();
    expect(ready).toBe(false);
    release();
    await waiting;
    expect(store.getCard('remote-1')?.front).toBe('What is fiat?');
  });

  it('returns the first call’s promise from a second init(), and resolves ready() when signed out', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401 })));
    const sync = new LearnCardsSync(new LearnStore());
    const first = sync.init();
    expect(sync.init()).toBe(first);
    await first;
    await expect(sync.ready()).resolves.toBeUndefined();
    expect(sync.isSynced()).toBe(false);
  });
});
