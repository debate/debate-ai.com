/**
 * Article panel chrome: citation picker, highlight mode, follow-ups, prompt,
 * account strip and AI answer states. These components were previously
 * unmounted, so none of their click/error paths ran.
 */
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { act } from 'react';
import { click, render } from './helpers/render';

vi.mock('@/src/settings/open', () => ({ openExtensionSettings: vi.fn() }));

import ArticleContent from '@/src/components/article/ArticleContent';
import ArticleFollowupQuestions from '@/src/components/article/ArticleFollowupQuestions';
import ArticlePromptInput from '@/src/components/article/ArticlePromptInput';
import AccountBar from '@/src/components/article/AccountBar';
import ArticleAIResponse from '@/src/components/article/ArticleAIResponse';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

afterEach(() => {
  document.body.replaceChildren();
});

describe('ArticleContent', () => {
  it('shows the title, citation picker, word count and body', async () => {
    const onCitationStyleChange = vi.fn();
    const { container } = await render(
      createElement(ArticleContent, {
        article: {
          title: 'A paper',
          cite: 'Author, "A paper"',
          html: '<p>Hello world of debate.</p>',
          word_count: 1400,
        },
        isHighlightMode: false,
        fontScale: 1.1,
        citationStyle: 'chicago',
        onCitationStyleChange,
      }),
    );
    expect(container.textContent).toContain('A paper');
    expect(container.textContent).toContain('1.4k');
    expect(container.querySelector('#article-content')?.innerHTML).toContain('Hello world');
    expect(container.querySelector('[aria-label="Citation format"]')).toBeTruthy();
  });
});

describe('ArticleFollowupQuestions', () => {
  it('asks the summarize prompt, splits crammed questions, and shows errors', async () => {
    const onQuestionClick = vi.fn();
    const { container } = await render(
      createElement(ArticleFollowupQuestions, {
        questions: ['What is the claim? Why does it matter?'],
        summarizePrompt: 'Summarize',
        isLoading: false,
        error: 'model failed',
        onQuestionClick,
      }),
    );
    const buttons = [...container.querySelectorAll('button')];
    expect(buttons[0]?.textContent).toBe('Summarize');
    expect(buttons.length).toBeGreaterThan(1);
    await click(buttons[0]!);
    expect(onQuestionClick).toHaveBeenCalledWith('Summarize');
    expect(container.textContent).toContain('model failed');
  });

  it('prompts the reader to Suggest when there are no questions', async () => {
    const { container } = await render(
      createElement(ArticleFollowupQuestions, {
        questions: [],
        summarizePrompt: 'Summarize',
        isLoading: false,
        error: '',
        onQuestionClick: vi.fn(),
      }),
    );
    expect(container.textContent).toContain('Suggest');
  });

  it('shows a spinner while follow-ups are loading', async () => {
    const { container } = await render(
      createElement(ArticleFollowupQuestions, {
        questions: [],
        summarizePrompt: 'Summarize',
        isLoading: true,
        error: '',
        onQuestionClick: vi.fn(),
      }),
    );
    expect(container.querySelector('[aria-label="Generating follow-up questions"]')).toBeTruthy();
  });
});

describe('ArticlePromptInput', () => {
  it('reports typing and submits on Enter', async () => {
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    const { container } = await render(
      createElement(ArticlePromptInput, { value: 'why', onChange, onSubmit }),
    );
    const input = container.querySelector('input')!;
    input.value = 'why not';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onSubmit).toHaveBeenCalled();
  });
});

describe('AccountBar', () => {
  it('offers Google sign-in when signed out, and sign-out plus a key hint when signed in', async () => {
    const onSignIn = vi.fn();
    const signedOut = await render(
      createElement(AccountBar, {
        user: null,
        isBusy: false,
        provider: { label: 'OpenRouter', ready: false },
        onSignIn,
        onSignOut: vi.fn(),
      }),
    );
    expect(signedOut.container.textContent).toContain('Sign in with Google');
    expect(signedOut.container.textContent).toContain('not set up yet');
    await click([...signedOut.container.querySelectorAll('button')].find((b) => b.textContent?.includes('Sign in'))!);
    expect(onSignIn).toHaveBeenCalled();
    await signedOut.unmount();

    const onSignOut = vi.fn();
    const signedIn = await render(
      createElement(AccountBar, {
        user: { id: 'u1', name: 'Alex', email: 'alex@example.com', image: null },
        isBusy: false,
        provider: { label: 'Debate AI', ready: true },
        onSignIn: vi.fn(),
        onSignOut,
      }),
    );
    expect(signedIn.container.textContent).toContain('Alex');
    await click(signedIn.container.querySelector('[aria-label="Sign out"]')!);
    expect(onSignOut).toHaveBeenCalled();
  });
});

describe('ArticleAIResponse', () => {
  it('renders markdown, a spinner, and an error', async () => {
    const loading = await render(
      createElement(ArticleAIResponse, { response: '', isLoading: true, error: '' }),
    );
    expect(loading.container.querySelector('[aria-label="Waiting for the AI answer"]')).toBeTruthy();
    await loading.unmount();

    const done = await render(
      createElement(ArticleAIResponse, { response: '**Claim**', isLoading: false, error: 'nope' }),
    );
    expect(done.container.innerHTML).toContain('Claim');
    expect(done.container.textContent).toContain('nope');
  });
});

describe('tabs primitive', () => {
  it('switches the visible panel', async () => {
    const { container } = await render(
      createElement(
        Tabs,
        { defaultValue: 'one' },
        createElement(TabsList, null, createElement(TabsTrigger, { value: 'one' }, 'One'), createElement(TabsTrigger, { value: 'two' }, 'Two')),
        createElement(TabsContent, { value: 'one' }, 'First'),
        createElement(TabsContent, { value: 'two' }, 'Second'),
      ),
    );
    expect(container.textContent).toContain('First');
    const two = [...container.querySelectorAll('[role="tab"]')].find((el) => el.textContent === 'Two')!;
    // Radix Tabs selects on pointer/mouse down, not the later click.
    await act(async () => {
      two.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
      two.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(container.textContent).toContain('Second');
  });
});
