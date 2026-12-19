import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import {
  HIGHLIGHT_CLASS,
  clearHighlights,
  highlightRange,
  highlightedPassages,
  removeHighlight,
} from '../src/highlights';
import {
  MAX_ARTICLE_CHARS,
  askQuestion,
  followupPrompt,
  followupSystemPrompt,
  parseFollowupQuestions,
  questionPrompt,
  splitQuestions,
  suggestQuestions,
  type GenerateRequest,
} from '../src/questions';
import { cleanContent, extractContent, loadSectionPages } from '../src/sections';

describe('highlights edge cases', () => {
  let root: HTMLElement;
  const range = (a: Node, ao: number, b: Node, bo: number) => {
    const r = document.createRange();
    r.setStart(a, ao);
    r.setEnd(b, bo);
    return r;
  };
  const first = (selector: string) => root.querySelector(selector)!.firstChild as Text;

  beforeEach(() => {
    document.body.innerHTML = '<div id="a"><p>Alpha beta gamma.</p><p>   </p><p>Delta</p></div>';
    root = document.getElementById('a')!;
  });

  it('returns null for a whitespace-only selection and adds no marks', () => {
    const spaces = root.querySelectorAll('p')[1]!.firstChild as Text;
    expect(highlightRange(range(spaces, 0, spaces, 3), root)).toBeNull();
    expect(root.querySelector('mark')).toBeNull();
  });

  it('marks the whole of a text node when the range covers it entirely', () => {
    const node = first('p');
    expect(highlightRange(range(node, 0, node, node.length), root)).toBeTruthy();
    expect(highlightedPassages(root)).toEqual(['Alpha beta gamma.']);
  });

  it('does not nest a highlight inside an existing one and leaves it intact', () => {
    const node = first('p');
    const id = highlightRange(range(node, 0, node, 5), root)!;
    const marked = root.querySelector('mark')!.firstChild as Text;
    expect(highlightRange(range(marked, 1, marked, 3), root)).toBeNull();
    expect(root.querySelectorAll('mark')).toHaveLength(1);
    expect(root.querySelector('mark')!.textContent).toBe('Alpha');
    expect((root.querySelector('mark') as HTMLElement).dataset.highlightId).toBe(id);
  });

  it('gives each highlight its own id', () => {
    const a = highlightRange(range(first('p'), 0, first('p'), 5), root);
    const p3 = root.querySelectorAll('p')[2]!.firstChild as Text;
    const b = highlightRange(range(p3, 0, p3, 5), root);
    expect(a && b && a !== b).toBe(true);
  });

  it('highlights only the unhighlighted text when a selection overlaps an existing mark', () => {
    const node = first('p');
    highlightRange(range(node, 0, node, 5), root); // "Alpha"
    const p = root.querySelector('p')!;
    const tail = p.lastChild as Text; // " beta gamma."
    const start = p.querySelector('mark')!.firstChild as Text;
    const id = highlightRange(range(start, 0, tail, 5), root)!;
    expect(id).toBeTruthy();
    const marks = Array.from(root.querySelectorAll<HTMLElement>('mark'));
    expect(marks.map((m) => m.dataset.highlightId)).toEqual([marks[0]!.dataset.highlightId, id]);
    expect(marks[1]!.textContent).toContain('beta');
  });

  it('removeHighlight with an unknown id changes nothing', () => {
    const node = first('p');
    highlightRange(range(node, 0, node, 5), root);
    const before = root.innerHTML;
    removeHighlight(root, 'nope');
    expect(root.innerHTML).toBe(before);
  });

  it('removeHighlight only removes the matching highlight', () => {
    const p1 = first('p');
    const keep = highlightRange(range(p1, 0, p1, 5), root)!;
    const p3 = root.querySelectorAll('p')[2]!.firstChild as Text;
    const drop = highlightRange(range(p3, 0, p3, 5), root)!;
    removeHighlight(root, drop);
    expect(root.querySelectorAll('mark')).toHaveLength(1);
    expect((root.querySelector('mark') as HTMLElement).dataset.highlightId).toBe(keep);
  });

  it('clearHighlights is a no-op without highlights and keeps the text', () => {
    const before = root.innerHTML;
    clearHighlights(root);
    expect(root.innerHTML).toBe(before);
    expect(highlightedPassages(root)).toEqual([]);
  });

  it('highlightedPassages normalises whitespace and skips blank marks', () => {
    root.innerHTML = `<mark class="${HIGHLIGHT_CLASS}" data-highlight-id="x">  a \n  b </mark><mark class="${HIGHLIGHT_CLASS}" data-highlight-id="y">   </mark>`;
    expect(highlightedPassages(root)).toEqual(['a b']);
  });

  it('ignores plain <mark> elements that are not highlights', () => {
    root.innerHTML = '<mark>plain</mark>';
    expect(highlightedPassages(root)).toEqual([]);
  });
});

describe('questions edge cases', () => {
  it('parseFollowupQuestions returns [] for empty or all-short input', () => {
    expect(parseFollowupQuestions('')).toEqual([]);
    expect(parseFollowupQuestions('a?\nb?\n\n  \n')).toEqual([]);
  });

  it('parseFollowupQuestions handles CRLF and surrounding whitespace', () => {
    expect(parseFollowupQuestions('  What is the main claim?  \r\n  Who disagrees with it?\r\n')).toEqual([
      'What is the main claim?',
      'Who disagrees with it?',
    ]);
  });

  it('parseFollowupQuestions keeps a question of exactly 11 characters and drops one of 10', () => {
    expect(parseFollowupQuestions('abcdefghij')).toEqual([]);
    expect(parseFollowupQuestions('abcdefghijk')).toEqual(['abcdefghijk']);
  });

  it('parseFollowupQuestions with a cap of 0 returns nothing', () => {
    expect(parseFollowupQuestions('What is the main claim?', 0)).toEqual([]);
  });

  it.each([
    [[], []],
    [['No question mark here'], ['No question mark here']],
    [['Single?'], ['Single?']],
    [['A? B? C?'], ['A?', 'B?', 'C?']],
    [['Why A? Trailing words'], ['Why A? Trailing words']],
    [['A? B? trailing'], ['A?', 'B?', 'trailing?']],
    [['Really?? Yes?'], ['Really?', 'Yes?']],
  ])('splitQuestions(%j) -> %j', (input, expected) => {
    expect(splitQuestions(input)).toEqual(expected);
  });

  it('followupSystemPrompt names the requested count', () => {
    expect(followupSystemPrompt(7)).toContain('Generate 7 thought-provoking');
  });

  it('questionPrompt defaults to the shared character cap', () => {
    const prompt = questionPrompt({ article: 'y'.repeat(MAX_ARTICLE_CHARS + 50), question: 'Q?' });
    expect(prompt).toContain('y'.repeat(MAX_ARTICLE_CHARS));
    expect(prompt).not.toContain('y'.repeat(MAX_ARTICLE_CHARS + 1));
  });

  it('questionPrompt labels both roles in the history and omits the heading without one', () => {
    const withHistory = questionPrompt({
      article: 'A',
      question: 'Q?',
      chatHistory: [
        { role: 'user', content: 'first' },
        { role: 'assistant', content: 'reply' },
      ],
    });
    expect(withHistory).toContain('Previous conversation:\nUser: first\nAssistant: reply');
    expect(questionPrompt({ article: 'A', question: 'Q?' })).not.toContain('Previous conversation');
  });

  it('followupPrompt omits the previous-questions section when the user asked nothing', () => {
    const prompt = followupPrompt({ article: 'A', chatHistory: [{ role: 'assistant', content: 'hi' }] });
    expect(prompt).not.toContain('Previous questions asked');
    expect(prompt).toContain('Generate 4 follow-up questions');
  });

  it('suggestQuestions rejects an empty article before calling the model', async () => {
    const generate = vi.fn(async (_: GenerateRequest) => 'x');
    await expect(suggestQuestions(generate, { article: '' })).rejects.toThrow('empty');
    expect(generate).not.toHaveBeenCalled();
  });

  it('askQuestion does not call the model for invalid input', async () => {
    const generate = vi.fn(async (_: GenerateRequest) => 'x');
    await expect(askQuestion(generate, { article: 'A', question: '\n\t' })).rejects.toThrow();
    expect(generate).not.toHaveBeenCalled();
  });

  it('forwards the abort signal and token limits to the model', async () => {
    const generate = vi.fn(async (_: GenerateRequest) => 'A long enough question?');
    const { signal } = new AbortController();
    await askQuestion(generate, { article: 'A', question: 'Q?', signal });
    await suggestQuestions(generate, { article: 'A', signal });
    expect(generate.mock.calls[0]![0]).toMatchObject({ maxTokens: 2048, signal });
    expect(generate.mock.calls[1]![0]).toMatchObject({ maxTokens: 1024, signal });
  });

  it('propagates a model failure', async () => {
    const generate = async () => {
      throw new Error('rate limited');
    };
    await expect(askQuestion(generate, { article: 'A', question: 'Q?' })).rejects.toThrow('rate limited');
    await expect(suggestQuestions(generate, { article: 'A' })).rejects.toThrow('rate limited');
  });
});

describe('sections edge cases', () => {
  const doc = (inner: string) => `<html><body><div class="doc">${inner}</div></body></html>`;

  it('extractContent strips style, noscript, template and nested ids', () => {
    const html = extractContent(
      doc('<style>p{}</style><noscript>n</noscript><template><b>t</b></template><p id="x"><span id="y">ok</span></p>'),
      '.doc',
    );
    expect(html).toBe('<p><span>ok</span></p>');
  });

  it('extractContent returns the first match only', () => {
    const html = extractContent('<div class="doc">one</div><div class="doc">two</div>', '.doc');
    expect(html).toBe('one');
  });

  it('extractContent returns an empty string for empty input', () => {
    expect(extractContent('', '.doc')).toBe('');
  });

  it('cleanContent does not mutate the source element', () => {
    const el = document.createElement('div');
    el.innerHTML = '<script>1</script><p id="k">x</p>';
    cleanContent(el);
    expect(el.querySelector('script')).not.toBeNull();
    expect(el.querySelector('#k')).not.toBeNull();
  });

  it('loadSectionPages handles no pages without fetching', async () => {
    const fetcher = vi.fn();
    await expect(loadSectionPages([], { selector: '.doc', fetcher: fetcher as unknown as typeof fetch })).resolves.toEqual([]);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('treats a rejected fetch as an empty page and keeps loading the rest', async () => {
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      if (String(url) === '/bad') throw new Error('network');
      return new Response(doc(`<p>${String(url)}</p>`));
    }) as unknown as typeof fetch;
    const pages = await loadSectionPages(
      [
        { url: '/bad', title: 'Bad' },
        { url: '/good', title: 'Good' },
      ],
      { selector: '.doc', fetcher },
    );
    expect(pages.map((p) => p.html)).toEqual(['', '<p>/good</p>']);
  });

  it('uses local content even when it is an empty string', async () => {
    const fetcher = vi.fn();
    const pages = await loadSectionPages([{ url: '/a', title: 'A' }], {
      selector: '.doc',
      local: () => '',
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(pages[0]!.html).toBe('');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('never exceeds the concurrency limit and preserves order', async () => {
    let active = 0;
    let peak = 0;
    const fetcher = (async (url: string | URL | Request) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return new Response(doc(String(url)));
    }) as typeof fetch;
    const input = Array.from({ length: 9 }, (_, i) => ({ url: `/p${i}`, title: `T${i}` }));
    const pages = await loadSectionPages(input, { selector: '.doc', fetcher, concurrency: 3 });
    expect(peak).toBeLessThanOrEqual(3);
    expect(pages.map((p) => p.html)).toEqual(input.map((p) => p.url));
  });

  it('treats a concurrency of 0 or less as one worker', async () => {
    const fetcher = (async (url: string | URL | Request) => new Response(doc(String(url)))) as typeof fetch;
    const pages = await loadSectionPages([{ url: '/a', title: 'A' }], { selector: '.doc', fetcher, concurrency: 0 });
    expect(pages[0]!.html).toBe('/a');
  });

  it('stops fetching once the signal is aborted', async () => {
    const controller = new AbortController();
    const fetcher = vi.fn(async () => {
      controller.abort();
      return new Response(doc('x'));
    }) as unknown as typeof fetch;
    const pages = await loadSectionPages(
      Array.from({ length: 5 }, (_, i) => ({ url: `/p${i}`, title: `${i}` })),
      { selector: '.doc', fetcher, concurrency: 1, signal: controller.signal },
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(pages.slice(1).every((p) => p.html === '')).toBe(true);
  });

  it('passes same-origin credentials and the signal to fetch', async () => {
    const fetcher = vi.fn(async () => new Response(doc('x'))) as unknown as typeof fetch;
    const { signal } = new AbortController();
    await loadSectionPages([{ url: '/a', title: 'A' }], { selector: '.doc', fetcher, signal });
    expect(fetcher).toHaveBeenCalledWith('/a', { signal, credentials: 'same-origin' });
  });
});
