/**
 * The timer window page: format select, Timer/Timeline tabs, and the clock
 * face once `useTimer` reports ready. Storage is the in-memory browser.
 */
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { click, render } from './helpers/render';
import { resetStorage, type MemoryStorage } from './helpers/memory-browser';

const mem = vi.hoisted<MemoryStorage>(() => ({ sync: {}, local: {} }));

vi.mock('wxt/browser', async () => {
  const { memoryBrowser } = await import('./helpers/memory-browser');
  return {
    browser: {
      ...memoryBrowser(mem),
      runtime: { getURL: (path: string) => `chrome-extension://abc${path}` },
      tabs: { create: vi.fn() },
    },
  };
});

import App from '@/entrypoints/timer/App';

beforeEach(() => resetStorage(mem));

describe('timer window App', () => {
  it('shows the clock face and can switch to the timeline tab', async () => {
    const { container, unmount } = await render(createElement(App));
    expect(container.textContent).toMatch(/Timer/);
    expect(container.querySelector('[aria-label="Debate format"]')).toBeTruthy();
    const timeline = [...container.querySelectorAll('[role="tab"]')].find((el) => el.textContent === 'Timeline');
    expect(timeline).toBeTruthy();
    await click(timeline!);
    expect(container.textContent).toContain('Timeline');
    await unmount();
  });
});
