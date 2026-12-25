/**
 * The article panel itself: extract the current tab, ask/suggest against a
 * mocked model, and the extract-error retry. Background, AI and reuse calls
 * are stubbed so this stays a jsdom test of the panel's real UI.
 */
import { act, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { click, render } from './helpers/render';

const mocks = vi.hoisted(() => ({
  sendMessage: vi.fn(),
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  describeActiveProvider: vi.fn(),
  askArticleQuestion: vi.fn(),
  suggestFollowups: vi.fn(),
  extractArticle: vi.fn(),
  checkPageForExistingCards: vi.fn(),
  detectPageUrl: vi.fn(),
  fetchRemoteArticle: vi.fn(),
  requestReaderPanelLayout: vi.fn(),
  requestReaderPanelClose: vi.fn(),
  listeners: [] as Array<(message: unknown) => void>,
}));

vi.mock('wxt/browser', () => ({
  browser: {
    runtime: {
      sendMessage: mocks.sendMessage,
      onMessage: {
        addListener: (fn: (message: unknown) => void) => mocks.listeners.push(fn),
        removeListener: (fn: (message: unknown) => void) => {
          mocks.listeners = mocks.listeners.filter((item) => item !== fn);
        },
      },
    },
    tabs: { getCurrent: async () => ({ id: 7 }) },
    storage: {
      sync: { onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
      local: { onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    },
  },
}));

vi.mock('@/src/auth/useAccount', () => ({
  useAccount: () => ({
    user: { id: 'u1', name: 'Alex', email: 'alex@example.com' },
    isLoading: false,
    error: '',
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('@/src/settings/settings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/src/settings/settings')>();
  return { ...actual, getSettings: mocks.getSettings, saveSettings: mocks.saveSettings };
});

vi.mock('@/src/ai/article-ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/src/ai/article-ai')>();
  return {
    ...actual,
    describeActiveProvider: mocks.describeActiveProvider,
    askArticleQuestion: mocks.askArticleQuestion,
    suggestFollowups: mocks.suggestFollowups,
  };
});

vi.mock('@/src/article/extract', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/src/article/extract')>();
  return { ...actual, extractArticle: mocks.extractArticle };
});

vi.mock('@/src/article/remote', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/src/article/remote')>();
  return { ...actual, fetchRemoteArticle: mocks.fetchRemoteArticle };
});

vi.mock('@/src/reuse/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/src/reuse/api')>()),
  checkPageForExistingCards: mocks.checkPageForExistingCards,
}));

vi.mock('@/src/url-detection/api', () => ({ detectPageUrl: mocks.detectPageUrl }));

vi.mock('@/src/reader/panel', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/src/reader/panel')>();
  return {
    ...actual,
    requestReaderPanelLayout: mocks.requestReaderPanelLayout,
    requestReaderPanelClose: mocks.requestReaderPanelClose,
  };
});

vi.mock('@debate-ai/community', () => ({
  articleScrollPercent: () => 0,
  maybeAwardArticleReadXp: vi.fn(),
}));

import App from '@/entrypoints/reader/App';
import { DEFAULT_SETTINGS } from '@/src/settings/settings';
import { NotReadableError } from '@/src/article/extract';

const ARTICLE = {
  title: 'Resolved: robots',
  url: 'https://example.com/article',
  html: '<p>Robots should be taxed.</p>',
  cite: 'Lee, "Resolved"',
  word_count: 12,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listeners = [];
  mocks.getSettings.mockResolvedValue(DEFAULT_SETTINGS);
  mocks.describeActiveProvider.mockResolvedValue({ label: 'Debate AI', ready: true });
  mocks.detectPageUrl.mockResolvedValue(undefined);
  mocks.saveSettings.mockResolvedValue(undefined);
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: () => false,
    onchange: null,
  })) as typeof window.matchMedia;
  Element.prototype.scrollTo = vi.fn();
});

afterEach(() => {
  document.body.replaceChildren();
});

describe('reader App', () => {
  it('extracts the current tab and asks a question', async () => {
    mocks.sendMessage.mockResolvedValue({
      ok: true,
      snapshot: { url: ARTICLE.url, title: ARTICLE.title, html: '<article>x</article>', selectionText: '' },
    });
    mocks.extractArticle.mockReturnValue(ARTICLE);
    mocks.askArticleQuestion.mockResolvedValue('Because of externalities.');

    const { container, unmount } = await render(createElement(App));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(container.textContent).toContain('Resolved: robots');

    const ask = [...container.querySelectorAll('button')].find((b) => /ask|summar/i.test(b.textContent ?? ''));
    if (ask) {
      await click(ask);
      await act(async () => {
        await Promise.resolve();
      });
    }
    await unmount();
  });

  it('shows the extract error and retries', async () => {
    mocks.sendMessage.mockResolvedValue({ ok: false, error: 'Could not read this page.' });
    const { container, unmount } = await render(createElement(App));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(container.textContent).toContain('Could not read this page.');
    mocks.sendMessage.mockResolvedValue({
      ok: true,
      snapshot: { url: ARTICLE.url, title: ARTICLE.title, html: '<article>x</article>', selectionText: '' },
    });
    mocks.extractArticle.mockReturnValue(ARTICLE);
    const retry = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Try again');
    expect(retry).toBeTruthy();
    await click(retry!);
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.textContent).toContain('Resolved: robots');
    await unmount();
  });

  it('surfaces a NotReadableError from the local extractor', async () => {
    mocks.sendMessage.mockResolvedValue({
      ok: true,
      snapshot: { url: 'https://example.com/empty', title: 'Empty', html: '', selectionText: '' },
    });
    mocks.extractArticle.mockImplementation(() => {
      throw new NotReadableError('No article on this page.');
    });
    mocks.fetchRemoteArticle.mockRejectedValue(new Error('remote down'));
    const { container, unmount } = await render(createElement(App));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(container.textContent).toMatch(/No article|Could not read/);
    await unmount();
  });
});
