/**
 * The Flashcards manage overlay (`learn-manage-ui.ts`) opened on one card by
 * a `?flashcard=<id>` link (`openLearnManageAt`): that card's row is
 * outlined, marked `aria-current` and scrolled into view; the plain
 * `openLearnManage()` marks nothing; and a second link replaces an overlay
 * that is already open.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

vi.mock('../src/index.js', () => ({ readDocIdFromBytes: () => null, stampDocId: (bytes: Uint8Array) => bytes }));

import { learnStore } from '../src/editor/learn-store-host';
import { openLearnManage, openLearnManageAt } from '../src/editor/learn-manage-ui';

const TODAY = '2026-11-30';
const scroll = vi.fn();
const originalScroll = HTMLElement.prototype.scrollIntoView;

function closeOverlay(): void {
  document.querySelector<HTMLButtonElement>('.pmd-learn-manage-close')?.click();
}

function rowFor(front: string): HTMLElement {
  const row = [...document.querySelectorAll<HTMLElement>('.pmd-learn-manage-card')].find(
    (r) => r.querySelector('.pmd-learn-manage-front')?.textContent === front,
  );
  if (!row) throw new Error(`no row for ${front}`);
  return row;
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401 })));
  HTMLElement.prototype.scrollIntoView = scroll;
  scroll.mockClear();
  for (const card of learnStore.listCards()) learnStore.deleteCard(card.id);
  learnStore.upsertCard({ id: 'card-a', type: 'qa', front: 'What is fiat?', back: 'Assumed action' }, TODAY);
  learnStore.upsertCard({ id: 'card-b', type: 'qa', front: 'What is a perm?', back: 'Both' }, TODAY);
});

afterEach(() => {
  closeOverlay();
  HTMLElement.prototype.scrollIntoView = originalScroll;
  vi.unstubAllGlobals();
});

describe('openLearnManageAt', () => {
  it('outlines and marks only the linked card, and scrolls it into view', () => {
    openLearnManageAt('card-b');
    const linked = rowFor('What is a perm?');
    const other = rowFor('What is fiat?');
    expect(linked.getAttribute('aria-current')).toBe('true');
    expect(linked.classList.contains('pmd-learn-manage-card-linked')).toBe(true);
    expect(other.hasAttribute('aria-current')).toBe(false);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.instances[0]).toBe(linked);
  });

  it('keeps the mark when the list re-renders after a store change', () => {
    openLearnManageAt('card-b');
    learnStore.upsertCard({ id: 'card-c', type: 'qa', front: 'What is a CP?', back: 'Counterplan' }, TODAY);
    expect(rowFor('What is a perm?').getAttribute('aria-current')).toBe('true');
    expect(document.querySelectorAll('[aria-current]')).toHaveLength(1);
  });

  it('replaces an overlay that is already open', () => {
    openLearnManage();
    expect(document.querySelector('[aria-current]')).toBeNull();
    openLearnManageAt('card-a');
    expect(document.querySelectorAll('.pmd-learn-manage-overlay')).toHaveLength(1);
    expect(rowFor('What is fiat?').getAttribute('aria-current')).toBe('true');
  });

  it('opens an unmarked overlay from the plain openLearnManage', () => {
    openLearnManage();
    expect(document.querySelectorAll('.pmd-learn-manage-overlay')).toHaveLength(1);
    expect(document.querySelector('[aria-current]')).toBeNull();
    expect(scroll).not.toHaveBeenCalled();
  });
});
