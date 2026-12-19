/**
 * OOXML parse helpers (`src/ooxml/parse.ts`): order-preserving XML
 * parse/serialize, body paragraph indexing, and text extraction.
 */

import { describe, expect, it } from 'vite-plus/test';
import {
  attrs,
  bodyParagraphsInOrder,
  children,
  findChild,
  parseXml,
  serializeXmlNodes,
  textContent,
} from '../src/ooxml/parse.js';

describe('parseXml + findChild/attrs/children', () => {
  it('preserves element order and attributes', () => {
    const xml = `<w:p xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Hi</w:t></w:r></w:p>`;
    const nodes = parseXml(xml);
    const p = findChild(nodes, 'w:p');
    expect(p).not.toBeNull();
    const kids = children(p!, 'w:p');
    expect(kids).toHaveLength(2);
    expect('w:pPr' in kids[0]!).toBe(true);
    expect('w:r' in kids[1]!).toBe(true);
    const style = findChild(children(kids[0]!, 'w:pPr'), 'w:pStyle');
    expect(attrs(style!)['w:val']).toBe('Heading1');
  });

  it('returns null / empty when tags are missing', () => {
    const nodes = parseXml(`<w:r><w:t>x</w:t></w:r>`);
    expect(findChild(nodes, 'w:p')).toBeNull();
    expect(children(nodes[0]!, 'w:missing')).toEqual([]);
    expect(attrs(nodes[0]!)).toEqual({});
  });
});

describe('serializeXmlNodes', () => {
  it('round-trips a fragment with attributes and text escaping', () => {
    const xml = `<w:r><w:t>A &amp; B &lt; C</w:t></w:r>`;
    const nodes = parseXml(xml);
    expect(textContent(nodes)).toBe('A & B < C');
    const out = serializeXmlNodes(nodes);
    expect(out).toContain('<w:r>');
    expect(out).toContain('A &amp; B &lt; C');
  });

  it('emits self-closing empty elements', () => {
    const nodes = parseXml(`<w:br/>`);
    expect(serializeXmlNodes(nodes)).toMatch(/<w:br\s*\/>/);
  });

  it('escapes attribute quotes', () => {
    const nodes = parseXml(`<w:pStyle w:val='say "hi"'/>`);
    const out = serializeXmlNodes(nodes);
    expect(out).toContain('&quot;');
  });
});

describe('bodyParagraphsInOrder', () => {
  it('collects body paragraphs, descends into sdt, skips tables', () => {
    const docXml = `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
      <w:p><w:r><w:t>one</w:t></w:r></w:p>
      <w:tbl><w:tr><w:tc><w:p><w:r><w:t>cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
      <w:sdt><w:sdtContent>
        <w:p><w:r><w:t>two</w:t></w:r></w:p>
        <w:sdt><w:sdtContent><w:p><w:r><w:t>nested</w:t></w:r></w:p></w:sdtContent></w:sdt>
      </w:sdtContent></w:sdt>
      <w:p><w:r><w:t>three</w:t></w:r></w:p>
    </w:body></w:document>`;
    const root = parseXml(docXml);
    const document = findChild(root, 'w:document')!;
    const body = findChild(children(document, 'w:document'), 'w:body')!;
    const paras = bodyParagraphsInOrder(children(body, 'w:body'));
    expect(paras.map((p) => textContent(p))).toEqual(['one', 'two', 'nested', 'three']);
  });
});

describe('textContent', () => {
  it('concatenates nested #text leaves and accepts arrays', () => {
    const nodes = parseXml(`<w:p><w:r><w:t>ab</w:t></w:r><w:r><w:t>cd</w:t></w:r></w:p>`);
    expect(textContent(nodes)).toBe('abcd');
    expect(textContent(nodes[0]!)).toBe('abcd');
  });
});
