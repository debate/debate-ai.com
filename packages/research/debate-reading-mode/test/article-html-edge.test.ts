import { describe, expect, it } from 'vite-plus/test';

import { safeUrl, sanitizeArticleHtml } from '../src/article-html';

const BASE = 'https://example.org/dir/post';

describe('safeUrl edge cases', () => {
  it.each([
    ['', null],
    ['   ', null],
    ['javascript:alert(1)', null],
    ['  JaVaScRiPt:alert(1)', null],
    ['vbscript:x', null],
    ['file:///etc/passwd', null],
    ['data:text/html;base64,AAAA', null],
    ['data:image/svg+xml;base64,AAAA', null],
    ['ftp://example.org/a', null],
    ['mailto:a@b.co', null],
    ['//cdn.example.net/a.png', 'https://cdn.example.net/a.png'],
    ['../up', 'https://example.org/up'],
    ['sibling', 'https://example.org/dir/sibling'],
    ['?q=1', 'https://example.org/dir/post?q=1'],
    ['  /trim  ', 'https://example.org/trim'],
    ['http://example.org/', 'http://example.org/'],
  ])('safeUrl(%j) -> %j', (input, expected) => {
    expect(safeUrl(input, BASE)).toBe(expected);
  });

  it.each(['png', 'jpeg', 'jpg', 'gif', 'webp', 'avif'])('keeps inline %s data images verbatim', (type) => {
    const uri = `data:image/${type};base64,AAAA`;
    expect(safeUrl(uri, BASE)).toBe(uri);
  });

  it('returns null when the base URL is itself unparseable and the value is relative', () => {
    expect(safeUrl('/x', 'not a url')).toBeNull();
  });
});

describe('sanitizeArticleHtml edge cases', () => {
  it('returns null for empty, whitespace-only or tag-only input', () => {
    expect(sanitizeArticleHtml('', BASE)).toBeNull();
    expect(sanitizeArticleHtml('   \n ', BASE)).toBeNull();
    expect(sanitizeArticleHtml('<div><span></span></div>', BASE)).toBeNull();
  });

  it('returns null for an image-only article, since it has no words', () => {
    expect(sanitizeArticleHtml('<img src="a.png" alt="only an image">', BASE)).toBeNull();
  });

  it('returns null when only dropped content is present', () => {
    expect(sanitizeArticleHtml('<script>alert(1)</script><style>p{}</style><svg><text>hi</text></svg>', BASE)).toBeNull();
  });

  it('removes dropped elements together with their text content', () => {
    const r = sanitizeArticleHtml('<p>keep</p><noscript>tracking pixel text</noscript><template>tpl</template>', BASE)!;
    expect(r.html).toBe('<p>keep</p>');
    expect(r.wordCount).toBe(1);
  });

  it('unwraps unknown tags but keeps their children', () => {
    const r = sanitizeArticleHtml('<custom-el><p>inner <font color="red">text</font></p></custom-el>', BASE)!;
    expect(r.html).toBe('<p>inner text</p>');
  });

  it('strips event handlers, styles, classes and ids from allowed tags', () => {
    const r = sanitizeArticleHtml('<p id="a" class="b" style="x" onmouseover="x()" data-x="1">t</p>', BASE)!;
    expect(r.html).toBe('<p>t</p>');
  });

  it('drops an anchor href that is unsafe but keeps the anchor text and hardens it', () => {
    const r = sanitizeArticleHtml('<a href="javascript:x()" title="t">click</a>', BASE)!;
    expect(r.html).toContain('>click</a>');
    expect(r.html).not.toContain('href');
    expect(r.html).toContain('rel="noopener noreferrer nofollow"');
  });

  it('removes images with no src or an unsafe src, but keeps surrounding text', () => {
    const r = sanitizeArticleHtml('<p>a<img alt="x">b<img src="javascript:x()">c</p>', BASE)!;
    expect(r.html).toBe('<p>abc</p>');
  });

  it('marks images lazy and no-referrer and resolves relative srcs', () => {
    const r = sanitizeArticleHtml('<p>text</p><img src="i.png" alt="pic" width="10">', BASE)!;
    expect(r.html).toContain('src="https://example.org/dir/i.png"');
    expect(r.html).toContain('loading="lazy"');
    expect(r.html).toContain('referrerpolicy="no-referrer"');
    expect(r.html).toContain('alt="pic"');
  });

  it('filters srcset candidates: unsafe and data urls are removed, descriptors kept', () => {
    const r = sanitizeArticleHtml(
      '<p>t</p><img src="a.png" srcset="a.png 1x, javascript:x() 2x, data:image/png;base64,AA 3x, /b.png 4x">',
      BASE,
    )!;
    expect(r.html).toContain('srcset="https://example.org/dir/a.png 1x, https://example.org/b.png 4x"');
  });

  it('drops a data-uri srcset candidate without leaking its payload, with or without a descriptor', () => {
    const r = sanitizeArticleHtml('<p>t</p><img src="a.png" srcset="data:image/png;base64,AAAA, /b.png 2x, data:image/gif;base64,BBBB">', BASE)!;
    expect(r.html).toContain('srcset="https://example.org/b.png 2x"');
    expect(r.html).not.toMatch(/AAAA|BBBB/);
  });

  it('omits srcset entirely when no candidate is safe', () => {
    const r = sanitizeArticleHtml('<p>t</p><img src="a.png" srcset="javascript:x() 1x">', BASE)!;
    expect(r.html).not.toContain('srcset');
  });

  it('keeps table structure attributes', () => {
    const r = sanitizeArticleHtml('<table><tr><th scope="col" colspan="2">H</th></tr><tr><td rowspan="2">c</td></tr></table>', BASE)!;
    expect(r.html).toContain('colspan="2"');
    expect(r.html).toContain('scope="col"');
    expect(r.html).toContain('rowspan="2"');
  });

  it('counts words from text only, not attribute values', () => {
    const r = sanitizeArticleHtml('<p title="many words in a title">two words</p>', BASE)!;
    expect(r.wordCount).toBe(2);
  });

  it('neutralizes markup smuggled through entity-encoded text', () => {
    const r = sanitizeArticleHtml('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>', BASE)!;
    expect(r.html).toContain('&lt;script&gt;');
    expect(r.html).not.toContain('<script');
  });

  it('drops forms, buttons, inputs and media wrappers wholesale', () => {
    const r = sanitizeArticleHtml('<p>x</p><form><button>go</button></form><video src="v.mp4">fallback</video><audio>a</audio>', BASE)!;
    expect(r.html).toBe('<p>x</p>');
  });
});
