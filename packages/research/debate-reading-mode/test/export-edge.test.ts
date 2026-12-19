import { describe, expect, it } from 'vite-plus/test';

import { exportFileName, exportableClone, exportableHtml, htmlToMarkdown, standaloneHtmlDocument } from '../src/export';

function rootOf(html: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = html;
  return root;
}

describe('exportFileName edge cases', () => {
  it.each([
    ['', 'document.md'],
    ['   ', 'document.md'],
    ['!!!', 'document.md'],
    ['日本語', 'document.md'],
    ['Café Déjà Vu', 'cafe-deja-vu.md'],
    ['  --Hello,   World!--  ', 'hello-world.md'],
    ['A_B/C\\D', 'a-b-c-d.md'],
  ])('names %j as %s', (title, expected) => {
    expect(exportFileName(title, 'md')).toBe(expected);
  });

  it('truncates the base to 80 characters', () => {
    const name = exportFileName('a'.repeat(200), 'docx');
    expect(name).toBe(`${'a'.repeat(80)}.docx`);
  });
});

describe('exportableClone', () => {
  it('removes skipped elements from the clone only', () => {
    const root = rootOf(
      '<p>keep</p><button>b</button><span aria-hidden="true">x</span><span data-export-skip>y</span><script>1</script><input><textarea></textarea>',
    );
    const clone = exportableClone(root);
    expect(clone.innerHTML).toBe('<p>keep</p>');
    expect(root.querySelector('button')).not.toBeNull();
  });
});

describe('htmlToMarkdown edge cases', () => {
  it('returns just a newline for an empty root', () => {
    expect(htmlToMarkdown(rootOf(''))).toBe('\n');
  });

  it('does not add the title when the text already starts with an h1', () => {
    expect(htmlToMarkdown(rootOf('<h1>Own</h1><p>x</p>'), 'Other')).toBe('# Own\n\nx\n');
  });

  it('drops empty headings and paragraphs', () => {
    expect(htmlToMarkdown(rootOf('<h3> </h3><p>  </p><p>ok</p>'))).toBe('ok\n');
  });

  it('keeps spaces outside bold markers', () => {
    expect(htmlToMarkdown(rootOf('<p>a<strong> bold </strong>b</p>'))).toBe('a **bold** b\n');
  });

  it('leaves an empty emphasis unwrapped', () => {
    expect(htmlToMarkdown(rootOf('<p>a<em> </em>b</p>'))).toBe('a b\n');
  });

  it('wraps nested emphasis and highlights', () => {
    expect(htmlToMarkdown(rootOf('<p><b><i>x</i></b> <mark>y</mark></p>'))).toBe('***x*** ==y==\n');
  });

  it('does not unwrap empty underline into tags', () => {
    expect(htmlToMarkdown(rootOf('<p>a<u> </u>b</p>'))).toBe('a b\n');
  });

  it('escapes markdown specials but not inside inline code', () => {
    expect(htmlToMarkdown(rootOf('<p>a_b *c* [d] \\ `e` <code>x_y*</code></p>'))).toBe(
      'a\\_b \\*c\\* \\[d\\] \\\\ \\`e\\` `x_y*`\n',
    );
  });

  it('turns <br> into a hard break', () => {
    expect(htmlToMarkdown(rootOf('<p>one<br>two</p>'))).toBe('one  \ntwo\n');
  });

  it('collapses whitespace runs in text', () => {
    expect(htmlToMarkdown(rootOf('<p>a \n\t  b</p>'))).toBe('a b\n');
  });

  it('keeps text of fragment-only and empty-href links without link syntax', () => {
    expect(htmlToMarkdown(rootOf('<p><a href="#x">top</a> <a>none</a> <a href="">empty</a></p>'))).toBe('top none empty\n');
  });

  it('drops links with no visible text but keeps their (empty) place', () => {
    expect(htmlToMarkdown(rootOf('<p>a<a href="https://e.co"> </a>b</p>'))).toBe('a b\n');
  });

  it('writes images with alt text, and skips images with no src', () => {
    expect(htmlToMarkdown(rootOf('<p><img src="https://e.co/i.png" alt="pic"><img alt="x"><img src="https://e.co/j.png"></p>'))).toBe(
      '![pic](https://e.co/i.png)![](https://e.co/j.png)\n',
    );
  });

  it('writes fenced code blocks preserving content and trimming one trailing newline', () => {
    expect(htmlToMarkdown(rootOf('<pre>a *b*\n  c\n</pre>'))).toBe('```\na *b*\n  c\n```\n');
  });

  it('prefixes every blockquote line, including blank separators, without trailing spaces', () => {
    expect(htmlToMarkdown(rootOf('<blockquote><p>one</p><p>two</p></blockquote>'))).toBe('> one\n>\n> two\n');
  });

  it('numbers ordered lists and indents three levels of nesting', () => {
    const md = htmlToMarkdown(rootOf('<ol><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ol>'));
    expect(md).toBe('1. a\n  - b\n    - c\n2. d\n');
  });

  it('joins paragraphs inside list items with a space and ignores non-li children', () => {
    expect(htmlToMarkdown(rootOf('<ul><li><p>one</p><p>two</p></li><div>skip</div></ul>'))).toBe('- one two\n');
  });

  it('pads ragged table rows and escapes pipes', () => {
    const md = htmlToMarkdown(rootOf('<table><tr><th>A</th><th>B</th><th>C</th></tr><tr><td>a|b</td></tr></table>'));
    expect(md).toBe('| A | B | C |\n| --- | --- | --- |\n| a\\|b |  |  |\n');
  });

  it('omits a table with no rows', () => {
    expect(htmlToMarkdown(rootOf('<table></table><p>after</p>'))).toBe('after\n');
  });

  it('treats a span containing block children as blocks', () => {
    expect(htmlToMarkdown(rootOf('<span><p>a</p><p>b</p></span>'))).toBe('a\n\nb\n');
  });

  it('separates loose text from the block that follows it inside a section', () => {
    expect(htmlToMarkdown(rootOf('<section>loose<h2>H</h2>tail</section>'))).toBe('loose\n\n## H\n\ntail\n');
  });

  it('ignores comments', () => {
    expect(htmlToMarkdown(rootOf('<p>a<!-- hidden -->b</p>'))).toBe('ab\n');
  });

  it('escapes the title it adds', () => {
    expect(htmlToMarkdown(rootOf('<p>x</p>'), 'a_b*')).toBe('# a\\_b\\*\n\nx\n');
  });

  it('does not mutate the source tree', () => {
    const root = rootOf('<p>x<button>no</button></p>');
    const before = root.innerHTML;
    htmlToMarkdown(root);
    expect(root.innerHTML).toBe(before);
  });
});

describe('exportableHtml / standaloneHtmlDocument edge cases', () => {
  it('strips fragment links, absolutizes the rest, and cleans controls', () => {
    const html = exportableHtml(rootOf('<a href="#a">in</a><a href="/p">out</a><img src="/i.png"><button>x</button>'));
    expect(html).not.toContain('href="#a"');
    expect(html).toContain('>in</a>');
    expect(html).toMatch(/href="https?:\/\/[^"]+\/p"/);
    expect(html).toMatch(/src="https?:\/\/[^"]+\/i\.png"/);
    expect(html).not.toContain('button');
  });

  it('escapes the title in both places and leaves the body markup alone', () => {
    const doc = standaloneHtmlDocument('A & "B" <i>', '<p>x</p>');
    expect(doc.match(/A &amp; &quot;B&quot; &lt;i&gt;/g)).toHaveLength(2);
    expect(doc).toContain('<p>x</p>');
    expect(doc.startsWith('<!doctype html>')).toBe(true);
  });
});
